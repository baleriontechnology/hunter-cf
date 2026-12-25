CREATE INDEX `idx_leads_email_created` ON `leads` (`email`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_leads_status_created` ON `leads` (`status`,`created_at`);