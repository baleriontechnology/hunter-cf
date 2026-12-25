CREATE TABLE `site_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`site_name` text DEFAULT 'Balerion Technology' NOT NULL,
	`contact_email` text DEFAULT '' NOT NULL,
	`support_phone` text DEFAULT '' NOT NULL,
	`favicon_url` text DEFAULT '' NOT NULL,
	`navbar_logo_url` text DEFAULT '' NOT NULL,
	`social_links` text DEFAULT '{}' NOT NULL,
	`seo_defaults` text DEFAULT '{}' NOT NULL,
	`nav_items` text DEFAULT '[]' NOT NULL,
	`updated_at` integer NOT NULL,
	`updated_by_id` text REFERENCES `user`(`id`) ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `services` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`slug` text NOT NULL,
	`short_description` text NOT NULL,
	`detailed_content` text DEFAULT '' NOT NULL,
	`icon` text DEFAULT '' NOT NULL,
	`deliverables` text DEFAULT '[]' NOT NULL,
	`starting_price` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_services_slug` ON `services` (`slug`);
--> statement-breakpoint
CREATE INDEX `idx_services_active` ON `services` (`is_active`);
--> statement-breakpoint
CREATE TABLE `testimonials` (
	`id` text PRIMARY KEY NOT NULL,
	`client_name` text NOT NULL,
	`client_title` text DEFAULT '' NOT NULL,
	`company_name` text DEFAULT '' NOT NULL,
	`avatar_url` text DEFAULT '' NOT NULL,
	`content` text NOT NULL,
	`rating` integer DEFAULT 5 NOT NULL,
	`source` text DEFAULT 'Direct' NOT NULL,
	`is_featured` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_testimonials_source` ON `testimonials` (`source`);
--> statement-breakpoint
CREATE INDEX `idx_testimonials_featured` ON `testimonials` (`is_featured`);
--> statement-breakpoint
CREATE TABLE `careers` (
	`id` text PRIMARY KEY NOT NULL,
	`role_title` text NOT NULL,
	`department` text NOT NULL,
	`location` text NOT NULL,
	`employment_type` text DEFAULT 'Full-Time' NOT NULL,
	`description` text NOT NULL,
	`requirements` text DEFAULT '[]' NOT NULL,
	`is_open` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_careers_open` ON `careers` (`is_open`);
--> statement-breakpoint
CREATE INDEX `idx_careers_dept` ON `careers` (`department`);
--> statement-breakpoint
CREATE INDEX `idx_careers_type` ON `careers` (`employment_type`);
