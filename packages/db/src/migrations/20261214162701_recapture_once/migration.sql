CREATE UNIQUE INDEX `submission_recapture_in_review_idx` ON `submission` (`updates_slug`) WHERE "submission"."status" = 'in-review';--> statement-breakpoint
-- Listings start from the commit they install, so the first refresh skips unchanged sources.
UPDATE `frontend` SET `source_head` = `commit_sha` WHERE `source_head` IS NULL;
