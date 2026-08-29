ALTER TABLE `escalations` ADD `trigger_message_id` text NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `escalations_trigger_message_idx` ON `escalations` (`trigger_message_id`);