CREATE TABLE `case_studies` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`slug` text NOT NULL,
	`client_industry` text NOT NULL,
	`challenge` text NOT NULL,
	`solution` text NOT NULL,
	`architecture_details` text DEFAULT '' NOT NULL,
	`metrics` text DEFAULT '[]' NOT NULL,
	`testimonial_ref` text REFERENCES `testimonials`(`id`) ON DELETE set null,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_case_studies_slug` ON `case_studies` (`slug`);
--> statement-breakpoint
CREATE INDEX `idx_case_studies_industry` ON `case_studies` (`client_industry`);
--> statement-breakpoint
CREATE INDEX `idx_case_studies_testimonial` ON `case_studies` (`testimonial_ref`);
