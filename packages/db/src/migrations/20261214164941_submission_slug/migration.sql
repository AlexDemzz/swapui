ALTER TABLE `submission` ADD `slug` text;--> statement-breakpoint
CREATE UNIQUE INDEX `submission_slug_active_idx` ON `submission` (`slug`) WHERE "submission"."status" in ('in-review', 'selected');