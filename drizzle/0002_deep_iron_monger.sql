CREATE TABLE `monthly_overrides` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`year` integer NOT NULL,
	`month` integer NOT NULL,
	`account_name` text NOT NULL,
	`amount` integer NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `monthly_overrides_year_account_month_idx` ON `monthly_overrides` (`year`,`account_name`,`month`);