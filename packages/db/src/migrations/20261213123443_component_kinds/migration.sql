-- A theme is a base you build on; targeted changes imported as "Whole UI" are components you add on top of it.
UPDATE `frontend` SET `kind` = 'component' WHERE `slug` IN ('one-click-model-effort-picker', 'workspace-shell', 'dio-mode');
