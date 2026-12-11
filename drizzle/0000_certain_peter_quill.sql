CREATE TABLE `activity_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kategori` text NOT NULL,
	`catalog_key` text NOT NULL,
	`bidang_id` integer,
	`kegiatan_id` integer NOT NULL,
	`tingkat_id` integer,
	`partisipasi_id` integer,
	`tahun_ajaran` integer NOT NULL,
	`semester_index` integer NOT NULL,
	`nama_kegiatan` text NOT NULL,
	`lokasi` text NOT NULL,
	`bobot` integer NOT NULL,
	`trust_status` text DEFAULT 'simulation' NOT NULL,
	`sudah_input_resmi` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `activity_entries_user_id_idx` ON `activity_entries` (`user_id`);--> statement-breakpoint
CREATE INDEX `activity_entries_user_trust_idx` ON `activity_entries` (`user_id`,`trust_status`);--> statement-breakpoint
CREATE TABLE `entry_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`activity_entry_id` text NOT NULL,
	`reporter_user_id` text NOT NULL,
	`reason` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`activity_entry_id`) REFERENCES `activity_entries`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reporter_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `entry_reports_activity_entry_id_idx` ON `entry_reports` (`activity_entry_id`);--> statement-breakpoint
CREATE INDEX `entry_reports_status_idx` ON `entry_reports` (`status`);--> statement-breakpoint
CREATE TABLE `moderation_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`activity_entry_id` text NOT NULL,
	`admin_user_id` text NOT NULL,
	`previous_status` text NOT NULL,
	`new_status` text NOT NULL,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`activity_entry_id`) REFERENCES `activity_entries`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`admin_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `moderation_logs_activity_entry_id_idx` ON `moderation_logs` (`activity_entry_id`);--> statement-breakpoint
CREATE INDEX `moderation_logs_admin_user_id_idx` ON `moderation_logs` (`admin_user_id`);--> statement-breakpoint
CREATE TABLE `proof_files` (
	`id` text PRIMARY KEY NOT NULL,
	`activity_entry_id` text NOT NULL,
	`user_id` text NOT NULL,
	`r2_key` text NOT NULL,
	`original_filename` text NOT NULL,
	`mime_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`sha256` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`activity_entry_id`) REFERENCES `activity_entries`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `proof_files_r2_key_unique` ON `proof_files` (`r2_key`);--> statement-breakpoint
CREATE INDEX `proof_files_activity_entry_id_idx` ON `proof_files` (`activity_entry_id`);--> statement-breakpoint
CREATE INDEX `proof_files_user_sha256_idx` ON `proof_files` (`user_id`,`sha256`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessions_user_id_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `sessions_expires_at_idx` ON `sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`name` text NOT NULL,
	`npm` text NOT NULL,
	`prodi` text NOT NULL,
	`angkatan` integer NOT NULL,
	`jenjang` text NOT NULL,
	`role` text DEFAULT 'student' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_npm_unique` ON `users` (`npm`);