-- They don't work on T3 Code 0.1.17 and their authors haven't updated them for it. Soft removal like "Remove listing": the slugs stay taken.
-- The source is freed so the author can submit it again once it works: no link produces a key without a slash.
UPDATE `frontend` SET `removed_at` = coalesce(`removed_at`, 1798047111754), `source_key` = 'unlisted:' || `slug` WHERE `slug` IN ('exact', 'luna', 'one-click-model-picker', 'quiet', 'realms');
