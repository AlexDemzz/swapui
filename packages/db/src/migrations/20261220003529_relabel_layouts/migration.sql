-- The capture called these themes because they span the page. One sidebar is a component; the
-- workspace shell restructures the whole app around its own sidebar, which makes it a Layout.
UPDATE `frontend` SET `kind` = 'component', `area` = 'sidebar' WHERE `slug` = 'project-rail-sidebar';--> statement-breakpoint
UPDATE `frontend` SET `kind` = 'layout', `area` = 'sidebar', `replaces` = '["sidebar"]' WHERE `slug` = 'workspace-shell';
