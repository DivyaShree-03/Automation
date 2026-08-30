"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import QRCode from "qrcode";
import { z } from "zod";
import { db } from "@/db";
import { appSettings, connectedAccounts } from "@/db/schema";
import { describeActionError } from "@/lib/action-error";
import { assertDashboardAuth } from "@/lib/auth";
import { getOrCreateSettings } from "@/lib/settings";
import { unipile } from "@/lib/unipile/client";
import type { AccountConnectionResponse } from "@/lib/unipile/schemas";

export type AccountActionState = {
  ok: boolean;
  error?: string;
  message?: string;
  accountId?: string;
  checkpoint?: string;
  qrDataUrl?: string;
  pairingCode?: string;
};

const instagramSchema = z.object({
  username: z.string().trim().min(1, "Instagram username is required"),
  password: z.string().min(1, "Instagram password is required"),
});

const checkpointSchema = z.object({
  accountId: z.string().trim().min(1),
  code: z.string().trim().min(1, "Verification code is required"),
});

const whatsappSchema = z.object({
  pairingPhoneNumber: z.string().trim().optional().default(""),
});

function checkpointField(response: AccountConnectionResponse, key: string) {
  const value = response.checkpoint?.[key];
  return typeof value === "string" ? value : undefined;
}

function checkpointType(response: AccountConnectionResponse) {
  return checkpointField(response, "type") || null;
}

function persistConnection(
  provider: "INSTAGRAM" | "WHATSAPP",
  response: AccountConnectionResponse,
  displayName?: string,
) {
  if (!response.account_id) {
    throw new Error("Unipile did not return an account ID");
  }

  const checkpoint = checkpointType(response);
  const waiting = Boolean(checkpoint || response.qr_code || response.qrCodeString);
  const now = new Date();

  db.insert(connectedAccounts)
    .values({
      id: response.account_id,
      provider,
      displayName: displayName || null,
      status: waiting ? "checkpoint" : "connected",
      checkpointType: checkpoint,
      checkpointExpiresAt: waiting ? new Date(Date.now() + 5 * 60_000) : null,
      lastError: null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: connectedAccounts.id,
      set: {
        ...(displayName ? { displayName } : {}),
        status: waiting ? "checkpoint" : "connected",
        checkpointType: checkpoint,
        checkpointExpiresAt: waiting ? new Date(Date.now() + 5 * 60_000) : null,
        lastError: null,
        updatedAt: now,
      },
    })
    .run();

  getOrCreateSettings();
  db.update(appSettings)
    .set({
      ...(provider === "INSTAGRAM"
        ? { instagramAccountId: response.account_id }
        : { whatsappAccountId: response.account_id }),
      updatedAt: now,
    })
    .where(eq(appSettings.id, 1))
    .run();

  return { accountId: response.account_id, checkpoint };
}

function refreshDashboard() {
  revalidatePath("/");
  revalidatePath("/settings");
}

export async function connectInstagramAction(
  _previous: AccountActionState,
  formData: FormData,
): Promise<AccountActionState> {
  await assertDashboardAuth();
  const input = instagramSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
  });
  if (!input.success) {
    return { ok: false, error: input.error.issues[0]?.message || "Invalid credentials" };
  }

  try {
    const response = await unipile.connectInstagram(
      input.data.username,
      input.data.password,
    );
    const result = persistConnection("INSTAGRAM", response, input.data.username);
    refreshDashboard();
    return {
      ok: true,
      accountId: result.accountId,
      checkpoint: result.checkpoint || undefined,
      message: result.checkpoint
        ? "Instagram needs a verification code."
        : "Instagram connected.",
    };
  } catch (error) {
    return { ok: false, error: describeActionError(error, "Connection failed") };
  }
}

export async function solveInstagramCheckpointAction(
  _previous: AccountActionState,
  formData: FormData,
): Promise<AccountActionState> {
  await assertDashboardAuth();
  const input = checkpointSchema.safeParse({
    accountId: formData.get("accountId"),
    code: formData.get("code"),
  });
  if (!input.success) {
    return { ok: false, error: input.error.issues[0]?.message || "Invalid code" };
  }

  try {
    const response = await unipile.solveCheckpoint(
      input.data.accountId,
      input.data.code,
    );
    const result = persistConnection("INSTAGRAM", {
      ...response,
      account_id: response.account_id || input.data.accountId,
    });
    refreshDashboard();
    return {
      ok: true,
      accountId: result.accountId,
      checkpoint: result.checkpoint || undefined,
      message: result.checkpoint
        ? "Another verification step is required."
        : "Instagram verification completed.",
    };
  } catch (error) {
    return { ok: false, error: describeActionError(error, "Verification failed") };
  }
}

export async function resendInstagramCheckpointAction(
  _previous: AccountActionState,
  formData: FormData,
): Promise<AccountActionState> {
  await assertDashboardAuth();
  const accountId = z.string().trim().min(1).safeParse(formData.get("accountId"));
  if (!accountId.success) {
    return { ok: false, error: "Missing account to resend a code for" };
  }

  try {
    const result = await unipile.resendCheckpoint(accountId.data);
    if (result.success === false) {
      return { ok: false, error: "Unipile could not resend the code" };
    }
    return {
      ok: true,
      accountId: accountId.data,
      checkpoint: "OTP",
      message: "A new verification code was requested. Check your phone again.",
    };
  } catch (error) {
    return { ok: false, error: describeActionError(error, "Resend failed") };
  }
}

export async function connectWhatsAppAction(
  _previous: AccountActionState,
  formData: FormData,
): Promise<AccountActionState> {
  await assertDashboardAuth();
  const input = whatsappSchema.parse({
    pairingPhoneNumber: formData.get("pairingPhoneNumber") || "",
  });

  try {
    const response = await unipile.connectWhatsApp(
      input.pairingPhoneNumber || undefined,
    );
    const result = persistConnection("WHATSAPP", response);
    // Unipile nests these under `checkpoint` (e.g. { type: "QRCODE", qrcode: "..." }
    // or { type: "PAIRING_CODE", code: "..." }) rather than at the top level.
    const qrContent =
      response.qr_code || response.qrCodeString || checkpointField(response, "qrcode");
    const qrDataUrl = qrContent
      ? qrContent.startsWith("data:image/")
        ? qrContent
        : await QRCode.toDataURL(qrContent, { width: 280, margin: 2 })
      : undefined;
    const pairingCode = response.code || checkpointField(response, "code");
    refreshDashboard();
    return {
      ok: true,
      accountId: result.accountId,
      checkpoint: result.checkpoint || undefined,
      qrDataUrl,
      pairingCode,
      message: qrDataUrl || pairingCode
        ? "Scan the QR code or use the pairing code in WhatsApp."
        : "WhatsApp connection started.",
    };
  } catch (error) {
    return { ok: false, error: describeActionError(error, "Connection failed") };
  }
}

export async function refreshAccountAction(formData: FormData) {
  await assertDashboardAuth();
  const accountId = z.string().trim().min(1).parse(formData.get("accountId"));

  try {
    const account = await unipile.getAccount(accountId);
    const providerStatus = account.sources?.[0]?.status?.toLowerCase();
    const status =
      providerStatus === "ok" || providerStatus === "connected"
        ? "connected"
        : providerStatus === "credentials" || providerStatus === "checkpoint"
          ? "checkpoint"
          : providerStatus === "disconnected"
            ? "disconnected"
            : "connecting";

    db.update(connectedAccounts)
      .set({
        displayName: account.name || undefined,
        status,
        lastError: null,
        updatedAt: new Date(),
      })
      .where(eq(connectedAccounts.id, accountId))
      .run();
  } catch (error) {
    db.update(connectedAccounts)
      .set({
        status: "failed",
        lastError: describeActionError(error, "Status refresh failed"),
        updatedAt: new Date(),
      })
      .where(eq(connectedAccounts.id, accountId))
      .run();
  }

  refreshDashboard();
}

export async function disconnectAccountAction(formData: FormData) {
  await assertDashboardAuth();
  const accountId = z.string().trim().min(1).parse(formData.get("accountId"));

  const account = db
    .select()
    .from(connectedAccounts)
    .where(eq(connectedAccounts.id, accountId))
    .get();

  // Best effort: still clean up local state even if Unipile no longer has
  // this account (e.g. it already self-destructed after a dropped session).
  try {
    await unipile.deleteAccount(accountId);
  } catch {
    // ignored — proceed to local cleanup regardless
  }

  db.delete(connectedAccounts).where(eq(connectedAccounts.id, accountId)).run();

  const settings = getOrCreateSettings();
  if (account?.provider === "INSTAGRAM" && settings.instagramAccountId === accountId) {
    db.update(appSettings)
      .set({
        instagramAccountId: null,
        publicUrl: null,
        webhookId: null,
        updatedAt: new Date(),
      })
      .where(eq(appSettings.id, 1))
      .run();
  } else if (account?.provider === "WHATSAPP" && settings.whatsappAccountId === accountId) {
    db.update(appSettings)
      .set({
        whatsappAccountId: null,
        operatorWhatsappChatId: null,
        updatedAt: new Date(),
      })
      .where(eq(appSettings.id, 1))
      .run();
  }

  refreshDashboard();
}
