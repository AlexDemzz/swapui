-- The workspace shell's recapture of this commit failed on v0.1.17 before captures tried the
-- newest nightly next. Dropping that attempt lets the refresh build the commit once more.
DELETE FROM `submission` WHERE `updates_slug` = 'workspace-shell' AND `user_id` = 'swapui-refresh' AND `cover_state` = 'failed' AND json_extract(`check`, '$.commit') = '8f73a4e3956fcdd103f76bb4a6aaad953caf0d2b';
