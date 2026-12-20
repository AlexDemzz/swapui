CREATE TABLE `t3_release` (
	`version` text PRIMARY KEY,
	`compat_at` integer,
	`swept_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
ALTER TABLE `frontend` ADD `broken_on` text;--> statement-breakpoint
ALTER TABLE `frontend` ADD `broken_reason` text;--> statement-breakpoint
ALTER TABLE `frontend` ADD `conflicts_checked_at` integer;--> statement-breakpoint
ALTER TABLE `submission` ADD `for_release` text;--> statement-breakpoint
-- Every release a listing was already built on, so the newest is known before the first sweep.
INSERT OR IGNORE INTO `t3_release` (`version`) SELECT DISTINCT `built_for` FROM `frontend` WHERE `built_for` IS NOT NULL;
