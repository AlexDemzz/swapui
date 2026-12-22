-- A listing built on a nightly no longer stores the release it failed on first: builtFor says it
-- needs the next one, and brokenOn now means it doesn't apply on that nightly either.
UPDATE `frontend` SET `broken_on` = NULL, `broken_reason` = NULL WHERE `built_for` LIKE '%-nightly.%' AND `cover_commit` = `commit_sha`;
