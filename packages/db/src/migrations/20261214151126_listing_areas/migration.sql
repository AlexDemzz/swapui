-- Areas are places in T3 Code: the thread details panel got its own, and usage is the Usage page.
UPDATE `frontend` SET `area` = 'thread-details' WHERE `slug` = 'speed-and-cache';--> statement-breakpoint
UPDATE `frontend` SET `area` = 'sidebar' WHERE `slug` = 'usage-rings';
