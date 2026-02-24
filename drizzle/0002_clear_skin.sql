CREATE TABLE `employee_tax_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employeeId` int NOT NULL,
	`dependents` int NOT NULL DEFAULT 0,
	`useWithholdingTable` boolean NOT NULL DEFAULT true,
	`fixedWithholdingTax` decimal(10,2) NOT NULL DEFAULT '0',
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `employee_tax_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `employee_tax_settings_employeeId_unique` UNIQUE(`employeeId`)
);
--> statement-breakpoint
CREATE TABLE `payroll_adjustments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employeeId` int NOT NULL,
	`adjustmentType` enum('refund','surcharge') NOT NULL,
	`amount` decimal(10,2) NOT NULL,
	`reason` text NOT NULL,
	`targetYearMonth` varchar(7) NOT NULL,
	`appliedYearMonth` varchar(7),
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `payroll_adjustments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `transportation_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employeeId` int NOT NULL,
	`distanceKm` decimal(6,1) NOT NULL,
	`dailyAmount` decimal(10,2) NOT NULL,
	`effectiveFrom` date NOT NULL,
	`note` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `transportation_settings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `wage_histories` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employeeId` int NOT NULL,
	`wageType` enum('hourly','monthly') NOT NULL DEFAULT 'hourly',
	`hourlyWage` decimal(10,2) NOT NULL,
	`overtimeWageRate` decimal(10,2) NOT NULL DEFAULT '1.25',
	`effectiveFrom` date NOT NULL,
	`note` text,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `wage_histories_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `withholding_tax_table` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tableType` enum('monthly','daily') NOT NULL DEFAULT 'monthly',
	`minWage` int NOT NULL,
	`maxWage` int NOT NULL,
	`dependents0` int NOT NULL DEFAULT 0,
	`dependents1` int NOT NULL DEFAULT 0,
	`dependents2` int NOT NULL DEFAULT 0,
	`dependents3` int NOT NULL DEFAULT 0,
	`dependents4` int NOT NULL DEFAULT 0,
	`dependents5` int NOT NULL DEFAULT 0,
	`dependents6` int NOT NULL DEFAULT 0,
	`dependents7plus` int NOT NULL DEFAULT 0,
	`fiscalYear` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `withholding_tax_table_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `employee_tax_settings` ADD CONSTRAINT `employee_tax_settings_employeeId_employees_id_fk` FOREIGN KEY (`employeeId`) REFERENCES `employees`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payroll_adjustments` ADD CONSTRAINT `payroll_adjustments_employeeId_employees_id_fk` FOREIGN KEY (`employeeId`) REFERENCES `employees`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payroll_adjustments` ADD CONSTRAINT `payroll_adjustments_createdBy_users_id_fk` FOREIGN KEY (`createdBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `transportation_settings` ADD CONSTRAINT `transportation_settings_employeeId_employees_id_fk` FOREIGN KEY (`employeeId`) REFERENCES `employees`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `wage_histories` ADD CONSTRAINT `wage_histories_employeeId_employees_id_fk` FOREIGN KEY (`employeeId`) REFERENCES `employees`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `wage_histories` ADD CONSTRAINT `wage_histories_createdBy_users_id_fk` FOREIGN KEY (`createdBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;