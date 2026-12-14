ALTER TABLE `frontend` ADD `cover_commit` text;--> statement-breakpoint
ALTER TABLE `frontend` ADD `source_checked_at` integer;--> statement-breakpoint
ALTER TABLE `submission` ADD `updates_slug` text;--> statement-breakpoint
UPDATE `frontend` SET `cover_commit` = `commit_sha`;--> statement-breakpoint
INSERT INTO `user` (`id`, `name`, `email`, `email_verified`) VALUES ('swapui-refresh', 'swapUI refresh', 'refresh@swapui.invalid', 0) ON CONFLICT DO NOTHING;
