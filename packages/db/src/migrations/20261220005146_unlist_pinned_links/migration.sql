-- Their links name a commit, so they could never follow a T3 Code release. Soft removal like "Remove listing": the slugs stay taken.
UPDATE `frontend` SET `removed_at` = coalesce(`removed_at`, 1797727909478) WHERE `slug` IN ('recent-models', 'speed-and-cache');
