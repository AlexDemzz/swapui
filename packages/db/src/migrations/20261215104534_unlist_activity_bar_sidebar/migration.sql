-- Taken down at the owner's request, the same soft removal as "Remove listing".
UPDATE `frontend` SET `removed_at` = coalesce(`removed_at`, 1797331529998) WHERE `slug` = 'activity-bar-sidebar';
