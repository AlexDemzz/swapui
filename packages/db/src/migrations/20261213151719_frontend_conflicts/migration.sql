CREATE TABLE `frontend_conflict` (
	`a` text NOT NULL,
	`b` text NOT NULL,
	`t3_version` text NOT NULL,
	`checked_at` integer NOT NULL,
	CONSTRAINT `frontend_conflict_pk` PRIMARY KEY(`a`, `b`),
	CONSTRAINT `fk_frontend_conflict_a_frontend_slug_fk` FOREIGN KEY (`a`) REFERENCES `frontend`(`slug`) ON DELETE CASCADE,
	CONSTRAINT `fk_frontend_conflict_b_frontend_slug_fk` FOREIGN KEY (`b`) REFERENCES `frontend`(`slug`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `frontend_conflict_b_idx` ON `frontend_conflict` (`b`);