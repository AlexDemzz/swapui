ALTER TABLE `frontend` ADD `source_key` text;--> statement-breakpoint
CREATE INDEX `frontend_source_key_idx` ON `frontend` (`source_key`);--> statement-breakpoint
UPDATE `frontend` SET `source_key` = 'hiteshrohira/t3-frontends/frontends/quiet' WHERE `source_url` = 'https://github.com/HiteshRohira/t3-frontends/tree/main/frontends/quiet';--> statement-breakpoint
UPDATE `frontend` SET `source_key` = 'hiteshrohira/t3-frontends/frontends/exact' WHERE `source_url` = 'https://github.com/HiteshRohira/t3-frontends/tree/main/frontends/exact';--> statement-breakpoint
UPDATE `frontend` SET `source_key` = 'nihar5hah/t3swap/data/patches/recent-models.patch' WHERE `source_url` = 'https://github.com/nihar5hah/t3swap/blob/789e13a19c3ecdfb5e3fb5c9a6daf0d4be649c35/data/patches/recent-models.patch';--> statement-breakpoint
UPDATE `frontend` SET `source_key` = 'nihar5hah/t3swap/data/patches/speed-and-cache.patch' WHERE `source_url` = 'https://github.com/nihar5hah/t3swap/blob/789e13a19c3ecdfb5e3fb5c9a6daf0d4be649c35/data/patches/speed-and-cache.patch';--> statement-breakpoint
UPDATE `frontend` SET `source_key` = 'juliobsz/minimal-usage-display' WHERE `source_url` = 'https://github.com/juliobsz/minimal-usage-display';--> statement-breakpoint
UPDATE `frontend` SET `source_key` = 'thelaggingway/t3code' WHERE `source_url` = 'https://github.com/thelaggingway/t3code/tree/custom-frontend';
