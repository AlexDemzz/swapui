-- Author screenshots are no longer shown: listings wait for the capture pipeline instead.
UPDATE `frontend` SET `cover_url` = NULL, `cover_state` = 'pending' WHERE `cover_state` = 'placeholder';
--> statement-breakpoint
-- Generic pipeline output (capture-lab generate.mjs, T3 Code 0.1.16, 2026-12-13).
UPDATE `frontend` SET `cover_url` = '/generated/recent-models.png', `cover_state` = 'generated' WHERE `slug` = 'recent-models';
--> statement-breakpoint
UPDATE `frontend` SET `cover_url` = '/generated/quiet.png', `cover_state` = 'generated' WHERE `slug` = 'quiet';
