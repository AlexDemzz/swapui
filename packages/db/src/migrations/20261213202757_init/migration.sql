CREATE TABLE `account` (
	`id` text PRIMARY KEY,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_account_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL UNIQUE,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	CONSTRAINT `fk_session_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`email` text NOT NULL UNIQUE,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `capture_usage` (
	`day` text NOT NULL,
	`user_id` text NOT NULL,
	`captures` integer DEFAULT 0 NOT NULL,
	CONSTRAINT `capture_usage_pk` PRIMARY KEY(`day`, `user_id`)
);
--> statement-breakpoint
CREATE TABLE `frontend` (
	`slug` text PRIMARY KEY,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`kind` text NOT NULL,
	`area` text NOT NULL,
	`scope` text NOT NULL,
	`scope_note` text,
	`author_handle` text NOT NULL,
	`author_github_id` text,
	`cover_url` text,
	`cover_state` text DEFAULT 'placeholder' NOT NULL,
	`source_url` text,
	`commit_sha` text,
	`built_for` text,
	`changed_files` text,
	`patch_urls` text,
	`installs` integer DEFAULT 0 NOT NULL,
	`added_at` integer NOT NULL,
	`removed_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `frontend_conflict` (
	`a` text NOT NULL,
	`b` text NOT NULL,
	`t3_version` text NOT NULL,
	`checked_at` integer NOT NULL,
	CONSTRAINT `frontend_conflict_pk` PRIMARY KEY(`a`, `b`),
	CONSTRAINT `fk_frontend_conflict_a_frontend_slug_fk` FOREIGN KEY (`a`) REFERENCES `frontend`(`slug`) ON DELETE CASCADE,
	CONSTRAINT `fk_frontend_conflict_b_frontend_slug_fk` FOREIGN KEY (`b`) REFERENCES `frontend`(`slug`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `submission` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`owner` text NOT NULL,
	`repo` text NOT NULL,
	`ref` text DEFAULT '' NOT NULL,
	`path` text DEFAULT '' NOT NULL,
	`source_url` text DEFAULT '' NOT NULL,
	`cover_url` text,
	`cover_state` text DEFAULT 'pending' NOT NULL,
	`title` text NOT NULL,
	`status` text DEFAULT 'in-review' NOT NULL,
	`check` text NOT NULL,
	`reviewer_note` text,
	`capture_started_at` integer,
	`frontend_slug` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_submission_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `account_userId_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE INDEX `session_userId_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);--> statement-breakpoint
CREATE INDEX `frontend_added_at_idx` ON `frontend` (`added_at`);--> statement-breakpoint
CREATE INDEX `frontend_author_github_id_idx` ON `frontend` (`author_github_id`);--> statement-breakpoint
CREATE INDEX `frontend_conflict_b_idx` ON `frontend_conflict` (`b`);--> statement-breakpoint
CREATE INDEX `submission_user_id_idx` ON `submission` (`user_id`);