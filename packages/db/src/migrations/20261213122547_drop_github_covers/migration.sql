-- A GitHub repository card isn't a preview: listings without a real screenshot wait for their generated capture and stay out of the feed until then.
UPDATE `frontend` SET `cover_url` = NULL, `cover_state` = 'pending' WHERE `cover_url` LIKE 'https://opengraph.githubassets.com/%';
