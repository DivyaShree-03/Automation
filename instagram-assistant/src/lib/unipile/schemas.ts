import { z } from "zod";

// z.string().default(fallback) only substitutes when the field is
// `undefined`. Unipile sends explicit `null` for these fields on non-text
// items (shared posts/reels, media, unnamed chats), which .default() does
// not catch, so those responses fail validation outright. This coalesces
// both missing and null to the fallback.
const stringWithFallback = (fallback: string) =>
  z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? fallback);

export const accountConnectionResponseSchema = z
  .object({
    object: z.string().optional(),
    account_id: z.string().optional(),
    checkpoint: z.record(z.string(), z.unknown()).optional(),
    qr_code: z.string().optional(),
    qrCodeString: z.string().optional(),
    code: z.string().optional(),
  })
  .passthrough();

export type AccountConnectionResponse = z.infer<
  typeof accountConnectionResponseSchema
>;

export const accountSchema = z
  .object({
    id: z.string(),
    type: z.string(),
    name: z.string().optional(),
    sources: z
      .array(
        z
          .object({
            status: z.string().optional(),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough();

export const chatSchema = z
  .object({
    id: z.string(),
    account_id: z.string(),
    account_type: z.string(),
    attendee_provider_id: z.string().optional(),
    name: stringWithFallback("Conversation"),
    timestamp: z.string().or(z.number()),
    unread_count: z.number().optional(),
    read_only: z.number().or(z.boolean()).optional(),
  })
  .passthrough();

export const chatListSchema = z
  .object({
    object: z.literal("ChatList").optional(),
    items: z.array(chatSchema),
    cursor: z.unknown().optional(),
  })
  .passthrough();

export const messageSchema = z
  .object({
    id: z.string(),
    message_id: z.string().optional(),
    account_id: z.string(),
    chat_id: z.string(),
    sender_id: z.string().optional(),
    sender_attendee_id: z.string().optional(),
    text: stringWithFallback(""),
    timestamp: z.string().or(z.number()),
    is_sender: z.number().or(z.boolean()),
  })
  .passthrough();

export const messageListSchema = z
  .object({
    object: z.literal("MessageList").optional(),
    items: z.array(messageSchema),
    cursor: z.unknown().optional(),
  })
  .passthrough();

export const messageSentSchema = z
  .object({
    object: z.literal("MessageSent").optional(),
    message_id: z.string().nullable().optional(),
  })
  .passthrough();

export const webhookSchema = z
  .object({
    id: z.string().optional(),
    webhook_id: z.string().optional(),
    request_url: z.string().optional(),
    source: z.string().optional(),
    name: z.string().optional(),
  })
  .passthrough();

export const webhookListSchema = z
  .object({
    items: z.array(webhookSchema).default([]),
    cursor: z.unknown().optional(),
  })
  .passthrough();

export const checkpointResendSchema = z
  .object({
    object: z.string().optional(),
    account_id: z.string().optional(),
    // Observed shapes vary (plain boolean vs. a nested status object), and we
    // only care about an explicit `false`, so accept anything here.
    success: z.unknown().optional(),
  })
  .passthrough();

export const webhookCreatedSchema = z
  .object({
    object: z.literal("WebhookCreated"),
    webhook_id: z.string(),
  })
  .passthrough();

export const newMessageWebhookSchema = z
  .object({
    account_id: z.string(),
    account_type: z.string(),
    account_info: z
      .object({
        user_id: z.string().optional(),
      })
      .passthrough()
      .optional(),
    event: z.string(),
    chat_id: z.string(),
    timestamp: z.string(),
    message_id: z.string(),
    message: z.string().nullable().optional(),
    // Unipile's authoritative flag for "this message was sent by the
    // connected account itself" (an echo of our own outbound send).
    // Comparing sender IDs is not reliable: the connected account can have a
    // different attendee_provider_id than account_info.user_id depending on
    // the provider, so this flag must be the primary echo signal.
    is_sender: z.union([z.boolean(), z.number()]).optional(),
    sender: z
      .object({
        attendee_id: z.string().optional(),
        attendee_name: z.string().optional(),
        attendee_provider_id: z.string().optional(),
      })
      .passthrough(),
    attachments: z.array(z.unknown()).optional().default([]),
  })
  .passthrough();

export type NewMessageWebhook = z.infer<typeof newMessageWebhookSchema>;
