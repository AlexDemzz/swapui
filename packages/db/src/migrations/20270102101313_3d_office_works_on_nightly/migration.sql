-- built_for, a 0.1.19 nightly, already says the 3D office needs the next release. broken_on means it doesn't apply on
-- that nightly either, and it does. Leaves a listing that moved to another commit or that a later check marked.
UPDATE `frontend` SET `broken_on` = NULL, `broken_reason` = NULL WHERE `slug` = '3d-office' AND `commit_sha` = '2b84e420ba0885129f5b2b0738556e7266baf687' AND `cover_commit` = `commit_sha` AND `built_for` = '0.1.19-nightly.20270102.7157' AND `broken_reason` LIKE 'build failed on T3 Code v0.1.18:%';
