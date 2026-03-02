CREATE TABLE `employee_social_insurance_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employeeId` int NOT NULL,
	`isHealthInsuranceApplicable` boolean NOT NULL DEFAULT false,
	`healthInsuranceEffectiveFrom` date,
	`isPensionApplicable` boolean NOT NULL DEFAULT false,
	`pensionEffectiveFrom` date,
	`standardMonthlyRemunerationOverride` int,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `employee_social_insurance_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `employee_social_insurance_settings_employeeId_unique` UNIQUE(`employeeId`)
);
--> statement-breakpoint
ALTER TABLE `employee_employment_insurance_settings` MODIFY COLUMN `isApplicable` boolean NOT NULL DEFAULT false;--> statement-breakpoint
ALTER TABLE `employee_employment_insurance_settings` ADD `effectiveFrom` date;--> statement-breakpoint
ALTER TABLE `employees` ADD `birthDate` date;--> statement-breakpoint
ALTER TABLE `employees` ADD `hireDate` date;--> statement-breakpoint
ALTER TABLE `employees` ADD `terminationDate` date;--> statement-breakpoint
ALTER TABLE `payroll_records` ADD `rawNormalWorkMinutes` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `payroll_records` ADD `rawOvertimeMinutes` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `payroll_settings` ADD `autoCalcHour` int DEFAULT 19 NOT NULL;--> statement-breakpoint
ALTER TABLE `payroll_settings` ADD `prefecture` varchar(20) DEFAULT '熊本' NOT NULL;--> statement-breakpoint
ALTER TABLE `employee_social_insurance_settings` ADD CONSTRAINT `employee_social_insurance_settings_employeeId_employees_id_fk` FOREIGN KEY (`employeeId`) REFERENCES `employees`(`id`) ON DELETE no action ON UPDATE no action;