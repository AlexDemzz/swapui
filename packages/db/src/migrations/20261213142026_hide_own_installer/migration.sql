-- t3+ is a standalone app with its own installer, not a T3 Code frontend: the generic capture pipeline can't build it, and its cover came from a t3+-specific capture.
UPDATE `frontend` SET `cover_url` = NULL, `cover_state` = 'pending' WHERE `slug` = 't3plus';
