-- The recent-models capture showed the demo's replay scenarios as models; it waits for the realistic demo backend.
UPDATE `frontend` SET `cover_url` = NULL, `cover_state` = 'pending' WHERE `slug` = 'recent-models';
