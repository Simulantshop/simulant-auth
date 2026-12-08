-- Idempotent (IF NOT EXISTS): activity_event/activity_presence findes allerede i drift (oprettet af scripts/create-activity-tables.cjs) og kom først nu med i drizzle-snapshottet. Nyt: view_as.
CREATE TABLE IF NOT EXISTS `activity_event` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`app` text NOT NULL,
	`action` text NOT NULL,
	`outcome` text DEFAULT 'success' NOT NULL,
	`user_id` text NOT NULL,
	`user_email` text,
	`user_name` text,
	`organization_id` text,
	`role` text,
	`target_type` text,
	`target_id` text,
	`target_label` text,
	`metadata` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `activity_event_org_created_idx` ON `activity_event` (`organization_id`,`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `activity_event_user_app_idx` ON `activity_event` (`user_id`,`app`,`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `activity_event_app_action_idx` ON `activity_event` (`app`,`action`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `activity_presence` (
	`user_id` text NOT NULL,
	`organization_id` text DEFAULT '' NOT NULL,
	`app` text NOT NULL,
	`day` text NOT NULL,
	`minutes` integer DEFAULT 1 NOT NULL,
	`first_seen_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `organization_id`, `app`, `day`)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `activity_presence_org_day_idx` ON `activity_presence` (`organization_id`,`day`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `view_as` (
	`session_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`organization_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `session`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `view_as_user_idx` ON `view_as` (`user_id`);