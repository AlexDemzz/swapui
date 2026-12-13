CREATE TABLE `frontend_pair` (
	`a` text NOT NULL,
	`b` text NOT NULL,
	`status` text NOT NULL,
	`t3_version` text NOT NULL,
	`checked_at` integer NOT NULL,
	CONSTRAINT `frontend_pair_pk` PRIMARY KEY(`a`, `b`),
	CONSTRAINT `fk_frontend_pair_a_frontend_slug_fk` FOREIGN KEY (`a`) REFERENCES `frontend`(`slug`) ON DELETE CASCADE,
	CONSTRAINT `fk_frontend_pair_b_frontend_slug_fk` FOREIGN KEY (`b`) REFERENCES `frontend`(`slug`) ON DELETE CASCADE
);
