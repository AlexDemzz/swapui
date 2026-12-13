-- Every listing links to GitHub: point the two patches T3 Swap hosts on its site to the same files in its GitHub repository, pinned to the commit read on 2026-12-13.
UPDATE `frontend` SET `source_url` = 'https://github.com/nihar5hah/t3swap/blob/789e13a19c3ecdfb5e3fb5c9a6daf0d4be649c35/data/patches/recent-models.patch', `commit_sha` = '789e13a19c3ecdfb5e3fb5c9a6daf0d4be649c35' WHERE `slug` = 'recent-models';
--> statement-breakpoint
UPDATE `frontend` SET `source_url` = 'https://github.com/nihar5hah/t3swap/blob/789e13a19c3ecdfb5e3fb5c9a6daf0d4be649c35/data/patches/speed-and-cache.patch', `commit_sha` = '789e13a19c3ecdfb5e3fb5c9a6daf0d4be649c35' WHERE `slug` = 'speed-and-cache';
