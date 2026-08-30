"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { describeActionError } from "@/lib/action-error";
import { assertDashboardAuth } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { getOrCreateSettings } from "@/lib/settings";
import { unipile } from "@/lib/unipile/client";

export type WebhookActionState = {
  ok: boolean;
  error?: string;
  message?: string;
};

const publicUrlSchema = z
  .url("Enter a valid public URL")
  .refine((value) => value.startsWith("https://"), "The public URL must use HTTPS");

export async function refreshWebhookAction(
  _previous: WebhookActionState,
  formData: FormData,
): Promise<WebhookActionState> {
  await assertDashboardAuth();
  const parsed = publicUrlSchema.safeParse(String(formData.get("publicUrl") || ""));
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message || "Invalid URL" };
  }

  const settings = getOrCreateSettings();
  const secret = getEnv().WEBHOOK_SECRET;
  if (!secret) return { ok: false, error: "WEBHOOK_SECRET is not configured" };
  if (!settings.instagramAccountId) {
    return { ok: false, error: "Connect Instagram before registering a webhook" };
  }

  const publicUrl = parsed.data.replace(/\/$/, "");
  try {
    if (settings.webhookId) await unipile.deleteWebhook(settings.webhookId);

    const webhook = await unipile.createMessagingWebhook({
      requestUrl: `${publicUrl}/api/webhooks/unipile`,
      accountId: settings.instagramAccountId,
      secret,
    });

    db.update(appSettings)
      .set({
        publicUrl,
        webhookId: webhook.webhook_id,
        updatedAt: new Date(),
      })
      .where(eq(appSettings.id, 1))
      .run();

    revalidatePath("/");
    revalidatePath("/settings");
    return { ok: true, message: "Instagram message webhook registered." };
  } catch (error) {
    return {
      ok: false,
      error: describeActionError(error, "Webhook registration failed"),
    };
  }
}
