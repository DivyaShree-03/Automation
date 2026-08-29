CREATE TABLE `app_settings` (
	`id` integer PRIMARY KEY DEFAULT 1 NOT NULL,
	`product_context` text DEFAULT '' NOT NULL,
	`model_override` text,
	`confidence_threshold` real DEFAULT 0.7 NOT NULL,
	`instagram_account_id` text,
	`whatsapp_account_id` text,
	`operator_whatsapp_chat_id` text,
	`public_url` text,
	`webhook_id` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `connected_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`display_name` text,
	`status` text DEFAULT 'connecting' NOT NULL,
	`checkpoint_type` text,
	`checkpoint_expires_at` integer,
	`last_error` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `connected_accounts_provider_idx` ON `connected_accounts` (`provider`);--> statement-breakpoint
CREATE TABLE `conversations` (
	`id` text PRIMARY KEY NOT NULL,
	`chat_id` text NOT NULL,
	`account_id` text NOT NULL,
	`participant_id` text,
	`participant_name` text DEFAULT 'Instagram user' NOT NULL,
	`state` text DEFAULT 'ai_active' NOT NULL,
	`clarification_count` integer DEFAULT 0 NOT NULL,
	`escalation_reason` text,
	`notification_state` text DEFAULT 'not_sent' NOT NULL,
	`last_message_preview` text DEFAULT '' NOT NULL,
	`last_message_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `conversations_chat_id_idx` ON `conversations` (`chat_id`);--> statement-breakpoint
CREATE INDEX `conversations_activity_idx` ON `conversations` (`last_message_at`);--> statement-breakpoint
CREATE INDEX `conversations_state_idx` ON `conversations` (`state`);--> statement-breakpoint
CREATE TABLE `escalations` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`category` text NOT NULL,
	`reason` text NOT NULL,
	`summary` text NOT NULL,
	`acknowledgement_sent_at` integer,
	`notification_sent_at` integer,
	`notification_state` text DEFAULT 'pending' NOT NULL,
	`last_error` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `escalations_conversation_idx` ON `escalations` (`conversation_id`);--> statement-breakpoint
CREATE INDEX `escalations_notification_idx` ON `escalations` (`notification_state`);--> statement-breakpoint
CREATE TABLE `messages` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`provider_message_id` text,
	`operation_key` text,
	`direction` text NOT NULL,
	`author_type` text NOT NULL,
	`text` text NOT NULL,
	`provider_timestamp` integer NOT NULL,
	`delivery_state` text DEFAULT 'received' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `messages_provider_id_idx` ON `messages` (`provider_message_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `messages_operation_key_idx` ON `messages` (`operation_key`);--> statement-breakpoint
CREATE INDEX `messages_conversation_time_idx` ON `messages` (`conversation_id`,`provider_timestamp`);--> statement-breakpoint
CREATE TABLE `webhook_events` (
	`id` text PRIMARY KEY NOT NULL,
	`event_key` text NOT NULL,
	`account_id` text NOT NULL,
	`chat_id` text NOT NULL,
	`message_id` text NOT NULL,
	`payload` text NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`attempt_count` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`lease_until` integer,
	`last_error` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `webhook_events_event_key_idx` ON `webhook_events` (`event_key`);--> statement-breakpoint
CREATE INDEX `webhook_events_work_idx` ON `webhook_events` (`state`,`next_attempt_at`,`lease_until`);