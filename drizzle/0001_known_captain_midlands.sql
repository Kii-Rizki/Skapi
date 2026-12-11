CREATE TABLE `password_reset_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`created_by_admin_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by_admin_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `password_reset_tokens_token_hash_unique` ON `password_reset_tokens` (`token_hash`);--> statement-breakpoint
CREATE INDEX `password_reset_tokens_user_id_idx` ON `password_reset_tokens` (`user_id`);--> statement-breakpoint
CREATE INDEX `password_reset_tokens_expires_at_idx` ON `password_reset_tokens` (`expires_at`);--> statement-breakpoint
ALTER TABLE `activity_entries` ADD `academic_term` text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX `activity_entries_academic_term_idx` ON `activity_entries` (`academic_term`);--> statement-breakpoint
ALTER TABLE `users` ADD `prodi_code` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `is_anonymous_name` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `hide_npm` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `rejection_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `pending_blocked` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `users_prodi_code_idx` ON `users` (`prodi_code`);--> statement-breakpoint
CREATE INDEX `users_angkatan_idx` ON `users` (`angkatan`);