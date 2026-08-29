import { z } from "zod";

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
    name: z.string().default("Conversation"),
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
    text: z.string().default(""),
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
