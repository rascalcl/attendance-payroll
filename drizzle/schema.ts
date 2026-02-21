import {
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
  decimal,
  boolean,
  date,
} from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * role: admin=管理者, accounting=経理, display=表示用, employee=従業員
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin", "accounting", "display", "employee"]).default("employee").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * 従業員マスタ（Manus認証ユーザーとは別に管理）
 * QRコードは employeeCode をベースに生成
 */
export const employees = mysqlTable("employees", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").references(() => users.id),
  employeeCode: varchar("employeeCode", { length: 32 }).notNull().unique(),
  name: varchar("name", { length: 100 }).notNull(),
  email: varchar("email", { length: 320 }),
  phone: varchar("phone", { length: 20 }),
  department: varchar("department", { length: 100 }),
  position: varchar("position", { length: 100 }),
  hourlyWage: decimal("hourlyWage", { precision: 10, scale: 2 }).default("1000"),
  overtimeWage: decimal("overtimeWage", { precision: 10, scale: 2 }).default("1250"),
  transportationFee: decimal("transportationFee", { precision: 10, scale: 2 }).default("0"),
  incomeTax: decimal("incomeTax", { precision: 10, scale: 2 }).default("0"),
  residentTax: decimal("residentTax", { precision: 10, scale: 2 }).default("0"),
  employmentInsurance: decimal("employmentInsurance", { precision: 10, scale: 2 }).default("0"),
  healthInsurance: decimal("healthInsurance", { precision: 10, scale: 2 }).default("0"),
  pensionInsurance: decimal("pensionInsurance", { precision: 10, scale: 2 }).default("0"),
  adjustmentAmount: decimal("adjustmentAmount", { precision: 10, scale: 2 }).default("0"),
  yearEndAdjustment: decimal("yearEndAdjustment", { precision: 10, scale: 2 }).default("0"),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Employee = typeof employees.$inferSelect;
export type InsertEmployee = typeof employees.$inferInsert;

/**
 * 出退勤記録
 */
export const attendanceRecords = mysqlTable("attendance_records", {
  id: int("id").autoincrement().primaryKey(),
  employeeId: int("employeeId").notNull().references(() => employees.id),
  checkIn: timestamp("checkIn").notNull(),
  checkOut: timestamp("checkOut"),
  breakMinutes: int("breakMinutes").default(60).notNull(),
  workMinutes: int("workMinutes"),
  overtimeMinutes: int("overtimeMinutes").default(0),
  note: text("note"),
  createdBy: int("createdBy").references(() => users.id),
  updatedBy: int("updatedBy").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type AttendanceRecord = typeof attendanceRecords.$inferSelect;
export type InsertAttendanceRecord = typeof attendanceRecords.$inferInsert;

/**
 * 給与設定（締日など）
 */
export const payrollSettings = mysqlTable("payroll_settings", {
  id: int("id").autoincrement().primaryKey(),
  closingDay: int("closingDay").default(25).notNull(), // 締日（1-31）
  overtimeThresholdMinutes: int("overtimeThresholdMinutes").default(480).notNull(), // 残業判定（分）デフォルト8時間
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PayrollSettings = typeof payrollSettings.$inferSelect;

/**
 * 月次給与レコード（確定済み）
 */
export const payrollRecords = mysqlTable("payroll_records", {
  id: int("id").autoincrement().primaryKey(),
  employeeId: int("employeeId").notNull().references(() => employees.id),
  yearMonth: varchar("yearMonth", { length: 7 }).notNull(), // "2026-02"
  workDays: int("workDays").default(0).notNull(),
  normalWorkMinutes: int("normalWorkMinutes").default(0).notNull(),
  overtimeMinutes: int("overtimeMinutes").default(0).notNull(),
  hourlyWage: decimal("hourlyWage", { precision: 10, scale: 2 }).notNull(),
  normalWage: decimal("normalWage", { precision: 10, scale: 2 }).default("0").notNull(),
  overtimeWage: decimal("overtimeWage", { precision: 10, scale: 2 }).default("0").notNull(),
  transportationFee: decimal("transportationFee", { precision: 10, scale: 2 }).default("0").notNull(),
  adjustmentAmount: decimal("adjustmentAmount", { precision: 10, scale: 2 }).default("0").notNull(),
  grossWage: decimal("grossWage", { precision: 10, scale: 2 }).default("0").notNull(),
  residentTax: decimal("residentTax", { precision: 10, scale: 2 }).default("0").notNull(),
  withholdingTax: decimal("withholdingTax", { precision: 10, scale: 2 }).default("0").notNull(),
  employmentInsurance: decimal("employmentInsurance", { precision: 10, scale: 2 }).default("0").notNull(),
  healthInsurance: decimal("healthInsurance", { precision: 10, scale: 2 }).default("0").notNull(),
  pensionInsurance: decimal("pensionInsurance", { precision: 10, scale: 2 }).default("0").notNull(),
  incomeTax: decimal("incomeTax", { precision: 10, scale: 2 }).default("0").notNull(),
  refund: decimal("refund", { precision: 10, scale: 2 }).default("0").notNull(),
  yearEndAdjustment: decimal("yearEndAdjustment", { precision: 10, scale: 2 }).default("0").notNull(),
  totalDeduction: decimal("totalDeduction", { precision: 10, scale: 2 }).default("0").notNull(),
  netWage: decimal("netWage", { precision: 10, scale: 2 }).default("0").notNull(),
  isConfirmed: boolean("isConfirmed").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PayrollRecord = typeof payrollRecords.$inferSelect;
export type InsertPayrollRecord = typeof payrollRecords.$inferInsert;
