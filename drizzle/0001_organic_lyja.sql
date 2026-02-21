CREATE TABLE `attendance_records` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employeeId` int NOT NULL,
	`checkIn` timestamp NOT NULL,
	`checkOut` timestamp,
	`breakMinutes` int NOT NULL DEFAULT 60,
	`workMinutes` int,
	`overtimeMinutes` int DEFAULT 0,
	`note` text,
	`createdBy` int,
	`updatedBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `attendance_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `employees` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int,
	`employeeCode` varchar(32) NOT NULL,
	`name` varchar(100) NOT NULL,
	`email` varchar(320),
	`phone` varchar(20),
	`department` varchar(100),
	`position` varchar(100),
	`hourlyWage` decimal(10,2) DEFAULT '1000',
	`overtimeWage` decimal(10,2) DEFAULT '1250',
	`transportationFee` decimal(10,2) DEFAULT '0',
	`incomeTax` decimal(10,2) DEFAULT '0',
	`residentTax` decimal(10,2) DEFAULT '0',
	`employmentInsurance` decimal(10,2) DEFAULT '0',
	`healthInsurance` decimal(10,2) DEFAULT '0',
	`pensionInsurance` decimal(10,2) DEFAULT '0',
	`adjustmentAmount` decimal(10,2) DEFAULT '0',
	`yearEndAdjustment` decimal(10,2) DEFAULT '0',
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `employees_id` PRIMARY KEY(`id`),
	CONSTRAINT `employees_employeeCode_unique` UNIQUE(`employeeCode`)
);
--> statement-breakpoint
CREATE TABLE `payroll_records` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employeeId` int NOT NULL,
	`yearMonth` varchar(7) NOT NULL,
	`workDays` int NOT NULL DEFAULT 0,
	`normalWorkMinutes` int NOT NULL DEFAULT 0,
	`overtimeMinutes` int NOT NULL DEFAULT 0,
	`hourlyWage` decimal(10,2) NOT NULL,
	`normalWage` decimal(10,2) NOT NULL DEFAULT '0',
	`overtimeWage` decimal(10,2) NOT NULL DEFAULT '0',
	`transportationFee` decimal(10,2) NOT NULL DEFAULT '0',
	`adjustmentAmount` decimal(10,2) NOT NULL DEFAULT '0',
	`grossWage` decimal(10,2) NOT NULL DEFAULT '0',
	`residentTax` decimal(10,2) NOT NULL DEFAULT '0',
	`withholdingTax` decimal(10,2) NOT NULL DEFAULT '0',
	`employmentInsurance` decimal(10,2) NOT NULL DEFAULT '0',
	`healthInsurance` decimal(10,2) NOT NULL DEFAULT '0',
	`pensionInsurance` decimal(10,2) NOT NULL DEFAULT '0',
	`incomeTax` decimal(10,2) NOT NULL DEFAULT '0',
	`refund` decimal(10,2) NOT NULL DEFAULT '0',
	`yearEndAdjustment` decimal(10,2) NOT NULL DEFAULT '0',
	`totalDeduction` decimal(10,2) NOT NULL DEFAULT '0',
	`netWage` decimal(10,2) NOT NULL DEFAULT '0',
	`isConfirmed` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `payroll_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `payroll_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`closingDay` int NOT NULL DEFAULT 25,
	`overtimeThresholdMinutes` int NOT NULL DEFAULT 480,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `payroll_settings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `users` MODIFY COLUMN `role` enum('user','admin','accounting','display','employee') NOT NULL DEFAULT 'employee';--> statement-breakpoint
ALTER TABLE `attendance_records` ADD CONSTRAINT `attendance_records_employeeId_employees_id_fk` FOREIGN KEY (`employeeId`) REFERENCES `employees`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `attendance_records` ADD CONSTRAINT `attendance_records_createdBy_users_id_fk` FOREIGN KEY (`createdBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `attendance_records` ADD CONSTRAINT `attendance_records_updatedBy_users_id_fk` FOREIGN KEY (`updatedBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employees` ADD CONSTRAINT `employees_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payroll_records` ADD CONSTRAINT `payroll_records_employeeId_employees_id_fk` FOREIGN KEY (`employeeId`) REFERENCES `employees`(`id`) ON DELETE no action ON UPDATE no action;