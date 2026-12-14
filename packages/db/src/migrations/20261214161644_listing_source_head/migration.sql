ALTER TABLE `frontend` ADD `source_head` text;--> statement-breakpoint
ALTER TABLE `frontend` ADD `source_check` text;--> statement-breakpoint
CREATE INDEX `submission_updates_slug_idx` ON `submission` (`updates_slug`);