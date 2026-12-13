-- Sources and reviewed commits the first seed missed: patch links and "check out commit" pins in T3 Swap's agent pages, read 2026-12-13.
UPDATE `frontend` SET `source_url` = 'https://t3swap.vercel.app/patches/recent-models.patch' WHERE `slug` = 'recent-models';
--> statement-breakpoint
UPDATE `frontend` SET `source_url` = 'https://t3swap.vercel.app/patches/speed-and-cache.patch' WHERE `slug` = 'speed-and-cache';
--> statement-breakpoint
UPDATE `frontend` SET `commit_sha` = '56055d8fd32b900d90fdb9969ac901632716f43c' WHERE `slug` = 'usage-rings';
--> statement-breakpoint
UPDATE `frontend` SET `commit_sha` = 'fb1bd1916e03e4223c07a7bfdd579581a72780d0' WHERE `slug` = 'quiet-thread-details';
--> statement-breakpoint
UPDATE `frontend` SET `commit_sha` = 'e320641a6e848295bc772c1cbc3711f05c78c8ff' WHERE `slug` = 'dio-mode';
--> statement-breakpoint
UPDATE `frontend` SET `commit_sha` = '62b3075fe4e14b6b67e42f1cfe5adb2c89f57b2e' WHERE `slug` = 'bubble-screenshot';
--> statement-breakpoint
UPDATE `frontend` SET `commit_sha` = 'f0b7a89aa2b69c12a8bbd27d5334a7a293899a14' WHERE `slug` = 'graphview';
--> statement-breakpoint
UPDATE `frontend` SET `commit_sha` = 'f4e9e73ecb7028725a6eb4e0c3c3dc1883f5feac' WHERE `slug` = 't3plus';
--> statement-breakpoint
UPDATE `frontend` SET `commit_sha` = '0542f104f1879a2dc641fd5de0baa82074eef855' WHERE `slug` = 'takt-web-ui';
