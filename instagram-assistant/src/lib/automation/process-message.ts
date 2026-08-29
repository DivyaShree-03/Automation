
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  conversations,
  escalations,
  messages,
  type Conversation,
  type Escalation,
  type WebhookEvent,
} from "@/db/schema";
import { findHardEscalation, normalizeDecision } from "@/lib/automation/guardrails";
import { decideReply, type AssistantDecision } from "@/lib/openrouter/client";
import { getOrCreateSettings } from "@/lib/settings";
import {
  AmbiguousDeliveryError,
  UnipileError,
  unipile,
} from "@/lib/unipile/client";
import { newMessageWebhookSchema } from "@/lib/unipile/schemas";

const ESCALATION_ACKNOWLEDGEMENT =
  "Thanks — a person from our team will connect with you shortly.";

function asDate(value: string | number) {
  if (typeof value === "number") {
    return new Date(value < 1_000_000_000_000 ? value * 1000 : value);
  }
  return new Date(value);
}

function upsertConversation(payload: ReturnType<typeof newMessageWebhookSchema.parse>) {
  const now = new Date();
  const participantName = payload.sender.attendee_name || "Instagram user";

  db.insert(conversations)
    .values({
      id: randomUUID(),
      chatId: payload.chat_id,
      accountId: payload.account_id,
      participantId:
        payload.sender.attendee_provider_id || payload.sender.attendee_id || null,
      participantName,
      lastMessagePreview: payload.message || "",
      lastMessageAt: asDate(payload.timestamp),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: conversations.chatId,
      set: {
        participantId:
          payload.sender.attendee_provider_id || payload.sender.attendee_id || null,
        participantName,
        lastMessagePreview: payload.message || "",
        lastMessageAt: asDate(payload.timestamp),
        updatedAt: now,
      },
    })
    .run();

  const conversation = db
    .select()
    .from(conversations)
    .where(eq(conversations.chatId, payload.chat_id))
    .get();

  if (!conversation) throw new Error("Unable to create conversation");
  return conversation;
}

function insertInboundMessage(
  conversation: Conversation,
  payload: ReturnType<typeof newMessageWebhookSchema.parse>,
) {
  db.insert(messages)
    .values({
      id: randomUUID(),
      conversationId: conversation.id,
      providerMessageId: payload.message_id,
      direction: "inbound",
      channel: "INSTAGRAM",
      authorType: "customer",
      text: payload.message || "",
      providerTimestamp: asDate(payload.timestamp),
      deliveryState: "received",
    })
    .onConflictDoNothing({ target: messages.providerMessageId })
    .run();
}

async function syncRecentHistory(conversation: Conversation) {
  const localCount = db
    .select({ id: messages.id })
    .from(messages)
    .where(eq(messages.conversationId, conversation.id))
    .all().length;

  if (localCount > 1) return;

  const history = await unipile.listMessages(conversation.chatId, 30);
  for (const item of history.items) {
    const isSender = item.is_sender === true || item.is_sender === 1;
    db.insert(messages)
      .values({
        id: randomUUID(),
        conversationId: conversation.id,
        providerMessageId: item.id,
        direction: isSender ? "outbound" : "inbound",
        channel: "INSTAGRAM",
        authorType: isSender ? "assistant" : "customer",
        text: item.text,
        providerTimestamp: asDate(item.timestamp),
        deliveryState: isSender ? "sent" : "received",
      })
      .onConflictDoNothing({ target: messages.providerMessageId })
      .run();
  }
}

function recentTurns(conversationId: string) {
  return db
    .select({ direction: messages.direction, text: messages.text })
    .from(messages)
    .where(
      and(
        eq(messages.conversationId, conversationId),
        eq(messages.channel, "INSTAGRAM"),
      ),
    )
    .orderBy(desc(messages.providerTimestamp))
    .limit(20)
    .all()
    .reverse();
}

async function sendTrackedMessage(input: {
  conversationId: string;
  operationKey: string;
  chatId: string;
  accountId?: string;
  channel: "INSTAGRAM" | "WHATSAPP";
  authorType: "assistant" | "system";
  text: string;
}) {
  const now = new Date();
  const insert = db
    .insert(messages)
    .values({
      id: randomUUID(),
      conversationId: input.conversationId,
      operationKey: input.operationKey,
      direction: "outbound",
      channel: input.channel,
      authorType: input.authorType,
      text: input.text,
      providerTimestamp: now,
      deliveryState: "pending",
    })
    .onConflictDoNothing({ target: messages.operationKey })
    .run();

  const existing = db
    .select()
    .from(messages)
    .where(eq(messages.operationKey, input.operationKey))
    .get();

  if (!existing) throw new Error("Unable to create outbound operation");
  if (insert.changes === 0) {
    if (existing.deliveryState === "sent") return existing;
    if (existing.deliveryState === "pending") {
      throw new AmbiguousDeliveryError(
        `Delivery state for ${input.operationKey} is ambiguous; manual review is required`,
      );
    }
    db.update(messages)
      .set({ deliveryState: "pending", lastError: null, updatedAt: now })
      .where(eq(messages.id, existing.id))
      .run();
  }

  try {
    const response = await unipile.sendMessage(
      input.chatId,
      input.text,
      input.accountId,
    );
    db.update(messages)
      .set({
        providerMessageId: response.message_id || null,
        deliveryState: "sent",
        lastError: null,
        updatedAt: new Date(),
      })
      .where(eq(messages.id, existing.id))
      .run();
    return existing;
  } catch (error) {
    if (error instanceof UnipileError) {
      db.update(messages)
        .set({
          deliveryState: "failed",
          lastError: error.message,
          updatedAt: new Date(),
        })
        .where(eq(messages.id, existing.id))
        .run();
    } else if (error instanceof AmbiguousDeliveryError) {
      db.update(messages)
        .set({ lastError: error.message, updatedAt: new Date() })
        .where(eq(messages.id, existing.id))
        .run();
    }
    throw error;
  }
}

async function sendEscalationNotification(
  conversation: Conversation,
  escalation: Escalation,
  settings = getOrCreateSettings(),
) {
  if (!settings.whatsappAccountId || !settings.operatorWhatsappChatId) {
    const message = "WhatsApp account or operator chat is not configured";
    db.update(escalations)
      .set({ notificationState: "failed", lastError: message, updatedAt: new Date() })
      .where(eq(escalations.id, escalation.id))
      .run();
    db.update(conversations)
      .set({ notificationState: "failed", updatedAt: new Date() })
      .where(eq(conversations.id, conversation.id))
      .run();
    throw new Error(message);
  }

  const alert = [
    "Human support needed for Instagram",
    `Customer: ${conversation.participantName}`,
    `Reason: ${escalation.reason}`,
    `Summary: ${escalation.summary}`,
    `Instagram chat: ${conversation.chatId}`,
  ].join("\n");

  try {
    await sendTrackedMessage({
      conversationId: conversation.id,
      operationKey: `escalation:${escalation.id}:whatsapp-alert`,
      chatId: settings.operatorWhatsappChatId,
      accountId: settings.whatsappAccountId,
      channel: "WHATSAPP",
      authorType: "system",
      text: alert,
    });
    db.update(escalations)
      .set({
        notificationState: "sent",
        notificationSentAt: new Date(),
        lastError: null,
        updatedAt: new Date(),
      })
      .where(eq(escalations.id, escalation.id))
      .run();
    db.update(conversations)
      .set({ notificationState: "sent", updatedAt: new Date() })
      .where(eq(conversations.id, conversation.id))
      .run();
  } catch (error) {
    const message = error instanceof Error ? error.message : "WhatsApp alert failed";
    db.update(escalations)
      .set({ notificationState: "failed", lastError: message, updatedAt: new Date() })
      .where(eq(escalations.id, escalation.id))
      .run();
    db.update(conversations)
      .set({ notificationState: "failed", updatedAt: new Date() })
      .where(eq(conversations.id, conversation.id))
      .run();
    throw error;
  }
}

async function escalateConversation(input: {
  conversation: Conversation;
  triggerMessageId: string;
  decision: Pick<AssistantDecision, "category" | "reason" | "summary">;
}) {
  const settings = getOrCreateSettings();
  const now = new Date();

  db.transaction((tx) => {
    tx.update(conversations)
      .set({
        state: "human_owned",
        escalationReason: input.decision.reason,
        notificationState: "pending",
        updatedAt: now,
      })
      .where(eq(conversations.id, input.conversation.id))
      .run();

    tx.insert(escalations)
      .values({
        id: randomUUID(),
        conversationId: input.conversation.id,
        triggerMessageId: input.triggerMessageId,
        category: input.decision.category,
        reason: input.decision.reason,
        summary: input.decision.summary || input.decision.reason,
        notificationState: "pending",
      })
      .onConflictDoNothing({ target: escalations.triggerMessageId })
      .run();
  });

  const escalation = db
    .select()
    .from(escalations)
    .where(eq(escalations.triggerMessageId, input.triggerMessageId))
    .get();
  if (!escalation) throw new Error("Unable to persist escalation");

  await sendTrackedMessage({
    conversationId: input.conversation.id,
    operationKey: `escalation:${escalation.id}:instagram-ack`,
    chatId: input.conversation.chatId,
    channel: "INSTAGRAM",
    authorType: "assistant",
    text: ESCALATION_ACKNOWLEDGEMENT,
  });

  db.update(escalations)
    .set({ acknowledgementSentAt: new Date(), updatedAt: new Date() })
    .where(eq(escalations.id, escalation.id))
    .run();

  try {
    await sendEscalationNotification(input.conversation, escalation, settings);
  } catch {
    // The conversation stays human-owned and the dashboard exposes a manual retry.
  }
}

export async function processMessageEvent(event: WebhookEvent) {
  const payload = newMessageWebhookSchema.parse(event.payload);
  const conversation = upsertConversation(payload);
  insertInboundMessage(conversation, payload);

  const existingEscalation = db
    .select()
    .from(escalations)
    .where(eq(escalations.triggerMessageId, payload.message_id))
    .get();
  if (existingEscalation) {
    await escalateConversation({
      conversation,
      triggerMessageId: payload.message_id,
      decision: {
        category: existingEscalation.category as AssistantDecision["category"],
        reason: existingEscalation.reason,
        summary: existingEscalation.summary,
      },
    });
    return;
  }

  if (conversation.state === "human_owned") return;

  await syncRecentHistory(conversation);
  const settings = getOrCreateSettings();
  const customerText = payload.message || "";
  const hardEscalation = findHardEscalation(customerText);

  let decision: AssistantDecision;
  if (hardEscalation) {
    decision = {
      action: "escalate",
      message: "",
      grounded: false,
      confidence: 1,
      ...hardEscalation,
    };
  } else if (!settings.productContext.trim()) {
    decision = {
      action: "escalate",
      message: "",
      category: "unsupported",
      grounded: false,
      confidence: 0,
      reason: "Product context has not been configured.",
      summary: customerText.slice(0, 500),
    };
  } else {
    decision = normalizeDecision(
      await decideReply({
        productContext: settings.productContext,
        turns: recentTurns(conversation.id),
        model: settings.modelOverride,
      }),
      {
        clarificationCount: conversation.clarificationCount,
        confidenceThreshold: settings.confidenceThreshold,
      },
    );
  }

  if (decision.action === "escalate") {
    await escalateConversation({
      conversation,
      triggerMessageId: payload.message_id,
      decision,
    });
    return;
  }

  await sendTrackedMessage({
    conversationId: conversation.id,
    operationKey: `event:${event.eventKey}:instagram-response`,
    chatId: conversation.chatId,
    channel: "INSTAGRAM",
    authorType: "assistant",
    text: decision.message,
  });

  db.update(conversations)
    .set({
      state: decision.action === "clarify" ? "awaiting_clarification" : "ai_active",
      clarificationCount:
        decision.action === "clarify" ? conversation.clarificationCount + 1 : 0,
      escalationReason: null,
      notificationState: "not_sent",
      lastMessagePreview: decision.message,
      lastMessageAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(conversations.id, conversation.id))
    .run();
}

export async function retryEscalationNotification(
  conversationId: string,
  options: { retryAmbiguous?: boolean } = {},
) {
  const conversation = db
    .select()
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .get();
  if (!conversation) throw new Error("Conversation not found");
  if (conversation.state !== "human_owned") {
    throw new Error("Only human-owned conversations can retry escalation alerts");
  }

  const escalation = db
    .select()
    .from(escalations)
    .where(eq(escalations.conversationId, conversationId))
    .orderBy(desc(escalations.createdAt))
    .limit(1)
    .get();
  if (!escalation) throw new Error("Escalation not found");
  if (escalation.notificationState === "sent") return;

  if (options.retryAmbiguous) {
    db.update(messages)
      .set({
        deliveryState: "failed",
        lastError: "Manual retry authorized after ambiguous delivery.",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(
            messages.operationKey,
            `escalation:${escalation.id}:whatsapp-alert`,
          ),
          eq(messages.deliveryState, "pending"),
        ),
      )
      .run();
  }

  await sendEscalationNotification(conversation, escalation);
}

export function getConversationMessages(conversationId: string) {
  return db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.providerTimestamp))
    .all();
}
