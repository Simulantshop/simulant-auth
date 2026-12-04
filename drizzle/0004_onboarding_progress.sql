CREATE TABLE `onboarding_progress` (
	`user_id` text NOT NULL,
	`system` text NOT NULL,
	`started_at` integer NOT NULL,
	`completed_at` integer,
	`version` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`user_id`, `system`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
