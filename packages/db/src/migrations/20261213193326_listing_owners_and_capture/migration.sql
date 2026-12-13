CREATE TABLE `capture_usage` (
	`day` text NOT NULL,
	`user_id` text NOT NULL,
	`captures` integer DEFAULT 0 NOT NULL,
	CONSTRAINT `capture_usage_pk` PRIMARY KEY(`day`, `user_id`)
);
--> statement-breakpoint
ALTER TABLE `frontend` ADD `author_github_id` text;--> statement-breakpoint
ALTER TABLE `frontend` ADD `removed_at` integer;--> statement-breakpoint
ALTER TABLE `submission` ADD `capture_started_at` integer;--> statement-breakpoint
ALTER TABLE `submission` ADD `frontend_slug` text;--> statement-breakpoint
CREATE INDEX `frontend_author_github_id_idx` ON `frontend` (`author_github_id`);