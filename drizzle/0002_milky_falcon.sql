DROP INDEX `proof_files_user_sha256_idx`;--> statement-breakpoint
CREATE UNIQUE INDEX `proof_files_user_sha256_uidx` ON `proof_files` (`user_id`,`sha256`);