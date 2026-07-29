CREATE TABLE `budget_accounts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`year` integer NOT NULL,
	`code` text DEFAULT '' NOT NULL,
	`name` text NOT NULL,
	`group_name` text DEFAULT 'regular' NOT NULL,
	`budget` integer DEFAULT 0 NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `budget_accounts_year_name_idx` ON `budget_accounts` (`year`,`name`);--> statement-breakpoint
CREATE TABLE `budget_years` (
	`year` integer PRIMARY KEY NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
