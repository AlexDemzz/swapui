ALTER TABLE `frontend` ADD `cover_state` text DEFAULT 'placeholder' NOT NULL;--> statement-breakpoint
ALTER TABLE `submission` ADD `cover_state` text DEFAULT 'pending' NOT NULL;