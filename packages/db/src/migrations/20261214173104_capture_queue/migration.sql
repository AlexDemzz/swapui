DROP INDEX `submission_user_id_idx`;--> statement-breakpoint
CREATE INDEX `submission_user_capture_idx` ON `submission` (`user_id`,`capture_started_at`);--> statement-breakpoint
CREATE INDEX `submission_pending_idx` ON `submission` (`cover_state`,`capture_started_at`);--> statement-breakpoint
CREATE INDEX `submission_capture_started_idx` ON `submission` (`capture_started_at`);