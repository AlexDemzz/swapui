-- Their links name a commit, so they could never follow a T3 Code release. Soft removal like "Remove listing": the slugs stay taken.
-- Unlike a takedown, the source is freed for a relink on a branch: no link produces a key without a slash.
UPDATE `frontend` SET `removed_at` = coalesce(`removed_at`, 1797727909478), `source_key` = 'unlisted:' || `slug` WHERE `slug` IN ('recent-models', 'speed-and-cache');
