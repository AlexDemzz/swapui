ALTER TABLE `submission` ADD `source_key` text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE `submission` SET `path` = '' WHERE json_extract(`check`, '$.source') = 'fork-branch';--> statement-breakpoint
UPDATE `submission` SET `source_key` = lower(`owner`) || '/' || lower(`repo`) || CASE WHEN json_extract(`check`, '$.source') = 'fork-branch' THEN '@' || `ref` WHEN `path` = '' THEN '' ELSE '/' || `path` END;--> statement-breakpoint
UPDATE `frontend` SET `source_key` = 'thelaggingway/t3code@custom-frontend' WHERE `source_key` = 'thelaggingway/t3code';--> statement-breakpoint
DROP INDEX `frontend_source_key_idx`;--> statement-breakpoint
CREATE UNIQUE INDEX `frontend_source_key_idx` ON `frontend` (`source_key`);
