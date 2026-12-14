CREATE TABLE `install_day` (
	`slug` text NOT NULL,
	`day` text NOT NULL,
	`installs` integer DEFAULT 0 NOT NULL,
	CONSTRAINT `install_day_pk` PRIMARY KEY(`slug`, `day`),
	CONSTRAINT `fk_install_day_slug_frontend_slug_fk` FOREIGN KEY (`slug`) REFERENCES `frontend`(`slug`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `install_day_day_idx` ON `install_day` (`day`);