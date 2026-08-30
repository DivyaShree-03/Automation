import { randomUUID, timingSafeEqual } from "node:crypto";
import { db } from "@/db";
import { webhookEvents } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { getOrCreateSettings } from "@/lib/settings";
import { newMessageWebhookSchema } from "@/lib/unipile/schemas";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 64 * 1024;

function secretsMatch(received: string | null, expected: string) {
  if (!received || !expected) return false;
  const receivedBytes = Buffer.from(received);
  const expectedBytes = Buffer.from(expected);
  return (
    receivedBytes.length === expectedBytes.length &&
    timingSafeEqual(receivedBytes, expectedBytes)
  );
}

export async function POST(request: Request) {
  const expectedSecret = getEnv().WEBHOOK_SECRET;
  if (!secretsMatch(request.headers.get("unipile-auth"), expectedSecret)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return Response.json({ error: "Payload too large" }, { status: 413 });
  }

  const body = await request.text();
  if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
    return Response.json({ error: "Payload too large" }, { status: 413 });
  }

  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (
    !raw ||
    typeof raw !== "object" ||
    (raw as Record<string, unknown>).event !== "message_received"
  ) {
    return Response.json({ accepted: true, ignored: "unsupported_event" });
  }

  const parsed = newMessageWebhookSchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "Invalid message payload" }, { status: 400 });
  }

  const payload = parsed.data;
  const settings = getOrCreateSettings();
  if (
    payload.account_type.toUpperCase() !== "INSTAGRAM" ||
    !settings.instagramAccountId ||
    payload.account_id !== settings.instagramAccountId
  ) {
    return Response.json({ error: "Unknown account" }, { status: 403 });
  }

  // Unipile's `is_sender` flag is the authoritative signal that this event
  // is an echo of our own outbound send (the connected account can use a
  // different id for account_info.user_id than for sender.attendee_provider_id
  // on the same account, so comparing those directly is not reliable and
  // previously let echoes through as if they were new customer messages).
  const isOwnEcho = payload.is_sender === true || payload.is_sender === 1;
  const ownProviderId = payload.account_info?.user_id;
  const sameProviderId =
    Boolean(ownProviderId) &&
    Boolean(payload.sender.attendee_provider_id) &&
    ownProviderId === payload.sender.attendee_provider_id;
  if (isOwnEcho || sameProviderId) {
    return Response.json({ accepted: true, ignored: "outgoing_echo" });
  }

  if (!payload.message?.trim()) {
    return Response.json({ accepted: true, ignored: "non_text_message" });
  }

  const eventKey = `${payload.account_id}:${payload.message_id}`;
  const result = db
    .insert(webhookEvents)
    .values({
      id: randomUUID(),
      eventKey,
      accountId: payload.account_id,
      chatId: payload.chat_id,
      messageId: payload.message_id,
      payload,
      state: "pending",
      nextAttemptAt: new Date(),
    })
    .onConflictDoNothing({ target: webhookEvents.eventKey })
    .run();

  return Response.json({ accepted: true, duplicate: result.changes === 0 });
}
