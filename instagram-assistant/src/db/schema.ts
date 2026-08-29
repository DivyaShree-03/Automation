import { sql } from "drizzle-orm";
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const createdAt = integer("created_at", { mode: "timestamp_ms" })
  .notNull()
  .default(sql`(unixepoch() * 1000)`);
const updatedAt = integer("updated_at", { mode: "timestamp_ms" })
  .notNull()
  .default(sql`(unixepoch() * 1000)`);

export const accountProviders = ["INSTAGRAM", "WHATSAPP"] as const;
export const accountStatuses = [
  "connecting",
  "checkpoint",
  "connected",
  "disconnected",
  "failed",
] as const;
export const conversationStates = [
  "ai_active",
  "awaiting_clarification",
  "human_owned",
] as const;
export const eventStates = [
  "pending",
  "processing",
  "completed",
  "failed",
  "ignored",
] as const;
export const notificationStates = [
  "not_sent",
  "pending",
  "sent",
  "failed",
] as const;

export const appSettings = sqliteTable("app_settings", {
  id: integer("id").primaryKey().default(1),
  productContext: text("product_context").notNull().default(""),
  modelOverride: text("model_override"),
  confidenceThreshold: real("confidence_threshold").notNull().default(0.7),
  instagramAccountId: text("instagram_account_id"),
  whatsappAccountId: text("whatsapp_account_id"),
  operatorWhatsappChatId: text("operator_whatsapp_chat_id"),
  publicUrl: text("public_url"),
  webhookId: text("webhook_id"),
  createdAt,
  updatedAt,
});

export const connectedAccounts = sqliteTable(
  "connected_accounts",
  {
    id: text("id").primaryKey(),
    provider: text("provider", { enum: accountProviders }).notNull(),
    displayName: text("display_name"),
    status: text("status", { enum: accountStatuses })
      .notNull()
      .default("connecting"),
    checkpointType: text("checkpoint_type"),
    checkpointExpiresAt: integer("checkpoint_expires_at", {
      mode: "timestamp_ms",
    }),
    lastError: text("last_error"),
    createdAt,
    updatedAt,
  },
  (table) => [index("connected_accounts_provider_idx").on(table.provider)],
);

export const conversations = sqliteTable(
  "conversations",
  {
    id: text("id").primaryKey(),
    chatId: text("chat_id").notNull(),
    accountId: text("account_id").notNull(),
    participantId: text("participant_id"),
    participantName: text("participant_name").notNull().default("Instagram user"),
    state: text("state", { enum: conversationStates })
      .notNull()
      .default("ai_active"),
    clarificationCount: integer("clarification_count").notNull().default(0),
    escalationReason: text("escalation_reason"),
    notificationState: text("notification_state", {
      enum: notificationStates,
    })
      .notNull()
      .default("not_sent"),
    lastMessagePreview: text("last_message_preview").notNull().default(""),
    lastMessageAt: integer("last_message_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("conversations_chat_id_idx").on(table.chatId),
    index("conversations_activity_idx").on(table.lastMessageAt),
    index("conversations_state_idx").on(table.state),
  ],
);

export const messages = sqliteTable(
  "messages",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    providerMessageId: text("provider_message_id"),
    operationKey: text("operation_key"),
    direction: text("direction", { enum: ["inbound", "outbound"] })
      .notNull(),
    channel: text("channel", { enum: ["INSTAGRAM", "WHATSAPP"] })
      .notNull()
      .default("INSTAGRAM"),
    authorType: text("author_type", { enum: ["customer", "assistant", "system"] })
      .notNull(),
    text: text("text").notNull(),
    providerTimestamp: integer("provider_timestamp", { mode: "timestamp_ms" })
      .notNull(),
    deliveryState: text("delivery_state", {
      enum: ["received", "pending", "sent", "failed"],
    })
      .notNull()
      .default("received"),
    lastError: text("last_error"),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("messages_provider_id_idx").on(table.providerMessageId),
    uniqueIndex("messages_operation_key_idx").on(table.operationKey),
    index("messages_conversation_time_idx").on(
      table.conversationId,
      table.providerTimestamp,
    ),
  ],
);

export const webhookEvents = sqliteTable(
  "webhook_events",
  {
    id: text("id").primaryKey(),
    eventKey: text("event_key").notNull(),
    accountId: text("account_id").notNull(),
    chatId: text("chat_id").notNull(),
    messageId: text("message_id").notNull(),
    payload: text("payload", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    state: text("state", { enum: eventStates }).notNull().default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
    nextAttemptAt: integer("next_attempt_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    leaseUntil: integer("lease_until", { mode: "timestamp_ms" }),
    lastError: text("last_error"),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("webhook_events_event_key_idx").on(table.eventKey),
    index("webhook_events_work_idx").on(
      table.state,
      table.nextAttemptAt,
      table.leaseUntil,
    ),
  ],
);

export const escalations = sqliteTable(
  "escalations",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    triggerMessageId: text("trigger_message_id").notNull(),
    category: text("category").notNull(),
    reason: text("reason").notNull(),
    summary: text("summary").notNull(),
    acknowledgementSentAt: integer("acknowledgement_sent_at", {
      mode: "timestamp_ms",
    }),
    notificationSentAt: integer("notification_sent_at", {
      mode: "timestamp_ms",
    }),
    notificationState: text("notification_state", {
      enum: notificationStates,
    })
      .notNull()
      .default("pending"),
    lastError: text("last_error"),
    createdAt,
    updatedAt,
  },
  (table) => [
    index("escalations_conversation_idx").on(table.conversationId),
    uniqueIndex("escalations_trigger_message_idx").on(table.triggerMessageId),
    index("escalations_notification_idx").on(table.notificationState),
  ],
);

export type AppSettings = typeof appSettings.$inferSelect;
export type ConnectedAccount = typeof connectedAccounts.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type WebhookEvent = typeof webhookEvents.$inferSelect;
export type Escalation = typeof escalations.$inferSelect;
