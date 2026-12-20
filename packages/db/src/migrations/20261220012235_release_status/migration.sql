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

-- Every stable release a listing was already built on, so the newest is known before the first sweep.
INSERT OR IGNORE INTO `t3_release` (`version`) SELECT DISTINCT `built_for` FROM `frontend` WHERE `built_for` GLOB '[0-9]*.[0-9]*.[0-9]*' AND `built_for` NOT GLOB '*[^0-9.]*';--> statement-breakpoint
-- Every release compat already stored conflicts for, so the builder and installs keep reading them.
INSERT INTO `t3_release` (`version`, `compat_at`) SELECT `t3_version`, max(`checked_at`) FROM `frontend_conflict` WHERE true GROUP BY `t3_version` ON CONFLICT (`version`) DO UPDATE SET `compat_at` = excluded.`compat_at`;
