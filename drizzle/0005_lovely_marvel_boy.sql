CREATE TABLE `employee_employment_insurance_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employeeId` int NOT NULL,
	`isApplicable` boolean NOT NULL DEFAULT true,
	`calculationType` enum('rate','fixed') NOT NULL DEFAULT 'rate',
	`rate` decimal(5,4) NOT NULL DEFAULT '0.0060',
	`fixedAmount` decimal(10,2) NOT NULL DEFAULT '0',
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `employee_employment_insurance_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `employee_employment_insurance_settings_employeeId_unique` UNIQUE(`employeeId`)
);
--> statement-breakpoint
CREATE TABLE `employee_resident_tax_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employeeId` int NOT NULL,
	`monthlyAmount` decimal(10,2) NOT NULL DEFAULT '0',
	`effectiveFrom` varchar(7) NOT NULL DEFAULT '2026-06',
	`note` text,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `employee_resident_tax_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `employee_resident_tax_settings_employeeId_unique` UNIQUE(`employeeId`)
);
--> statement-breakpoint
ALTER TABLE `employee_employment_insurance_settings` ADD CONSTRAINT `employee_employment_insurance_settings_employeeId_employees_id_fk` FOREIGN KEY (`employeeId`) REFERENCES `employees`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employee_resident_tax_settings` ADD CONSTRAINT `employee_resident_tax_settings_employeeId_employees_id_fk` FOREIGN KEY (`employeeId`) REFERENCES `employees`(`id`) ON DELETE no action ON UPDATE no action;