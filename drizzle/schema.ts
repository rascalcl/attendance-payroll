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
  birthDate: date("birthDate"), // 生年月日（介護保険判定用）
  hireDate: date("hireDate"), // 雇用開始日
  terminationDate: date("terminationDate"), // 雇用終了日（退職日）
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
  autoCalcHour: int("autoCalcHour").default(19).notNull(), // 自動再計算時刻（JST）デフォルト19時
  prefecture: varchar("prefecture", { length: 20 }).default("熊本").notNull(), // 都道府県（社会保険料率参照用）
  adminMemo: text("adminMemo"), // 管理者備忘録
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
  rawWorkMinutes: int("rawWorkMinutes").default(0).notNull(), // 15分切り捨て前の合計労働時間（分）
  rawNormalWorkMinutes: int("rawNormalWorkMinutes").default(0).notNull(), // 15分切り捨て前の通常労働時間（分）
  rawOvertimeMinutes: int("rawOvertimeMinutes").default(0).notNull(), // 15分切り捨て前の残業時間（分）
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
  // 内訳メモ（計算根拠を保存）
  transportationNote: text("transportationNote"), // 例: "22日 × ¥500"
  withholdingNote: text("withholdingNote"), // 例: "令和7年分税額表 扶養0人"
  adjustmentNote: text("adjustmentNote"), // 例: "還付: 2026-01分 ¥3,000 (年末調整)"
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PayrollRecord = typeof payrollRecords.$inferSelect;
export type InsertPayrollRecord = typeof payrollRecords.$inferInsert;

/**
 * 時給・月給の変更履歴（過去データ保護）
 * 給与計算は対象期間に有効なwage_historiesレコードを参照する
 */
export const wageHistories = mysqlTable("wage_histories", {
  id: int("id").autoincrement().primaryKey(),
  employeeId: int("employeeId").notNull().references(() => employees.id),
  wageType: mysqlEnum("wageType", ["hourly", "monthly"]).default("hourly").notNull(),
  hourlyWage: decimal("hourlyWage", { precision: 10, scale: 2 }).notNull(),
  overtimeWageRate: decimal("overtimeWageRate", { precision: 10, scale: 2 }).default("1.25").notNull(), // 残業割増率
  effectiveFrom: date("effectiveFrom").notNull(), // 適用開始日
  note: text("note"),
  createdBy: int("createdBy").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type WageHistory = typeof wageHistories.$inferSelect;
export type InsertWageHistory = typeof wageHistories.$inferInsert;

/**
 * 交通費設定（距離帯ごとの金額設定）
 * 出勤1日あたりの交通費 = 設定金額（出勤日数と乗じて月次交通費を計算）
 */
export const transportationSettings = mysqlTable("transportation_settings", {
  id: int("id").autoincrement().primaryKey(),
  employeeId: int("employeeId").notNull().references(() => employees.id),
  distanceKm: decimal("distanceKm", { precision: 6, scale: 1 }).notNull(), // 片道距離（km）
  dailyAmount: decimal("dailyAmount", { precision: 10, scale: 2 }).notNull(), // 1日あたりの交通費（daily時）または月額固定額（monthly時）
  calculationType: mysqlEnum("calculationType", ["daily", "monthly"]).default("daily").notNull(), // daily=日額×出勤日数, monthly=月額固定
  effectiveFrom: date("effectiveFrom").notNull(),
  note: text("note"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type TransportationSetting = typeof transportationSettings.$inferSelect;
export type InsertTransportationSetting = typeof transportationSettings.$inferInsert;

/**
 * 給与調整（還付・追徴）
 * 給与計算時に未適用のものを自動反映し、適用後はappliedYearMonthをセット
 */
export const payrollAdjustments = mysqlTable("payroll_adjustments", {
  id: int("id").autoincrement().primaryKey(),
  employeeId: int("employeeId").notNull().references(() => employees.id),
  adjustmentType: mysqlEnum("adjustmentType", ["refund", "surcharge"]).notNull(), // refund=還付, surcharge=追徴
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  reason: text("reason").notNull(), // 理由（例：年末調整還付、源泉徴収過不足）
  targetYearMonth: varchar("targetYearMonth", { length: 7 }).notNull(), // 反映予定月 "2026-02"
  appliedYearMonth: varchar("appliedYearMonth", { length: 7 }), // 実際に反映された月（nullなら未適用）
  createdBy: int("createdBy").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PayrollAdjustment = typeof payrollAdjustments.$inferSelect;
export type InsertPayrollAdjustment = typeof payrollAdjustments.$inferInsert;

/**
 * 源泉徴収税額テーブル（国税庁データをキャッシュ）
 * 月額給与と扶養親族等の数から税額を参照する
 */
export const withholdingTaxTable = mysqlTable("withholding_tax_table", {
  id: int("id").autoincrement().primaryKey(),
  tableType: mysqlEnum("tableType", ["monthly", "daily"]).default("monthly").notNull(),
  minWage: int("minWage").notNull(), // 以上（円）
  maxWage: int("maxWage").notNull(), // 未満（円）
  dependents0: int("dependents0").default(0).notNull(), // 扶養0人
  dependents1: int("dependents1").default(0).notNull(),
  dependents2: int("dependents2").default(0).notNull(),
  dependents3: int("dependents3").default(0).notNull(),
  dependents4: int("dependents4").default(0).notNull(),
  dependents5: int("dependents5").default(0).notNull(),
  dependents6: int("dependents6").default(0).notNull(),
  dependents7plus: int("dependents7plus").default(0).notNull(), // 7人以上
  fiscalYear: int("fiscalYear").notNull(), // 適用年度
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type WithholdingTaxEntry = typeof withholdingTaxTable.$inferSelect;

/**
 * 従業員の扶養人数設定
 */
export const employeeTaxSettings = mysqlTable("employee_tax_settings", {
  id: int("id").autoincrement().primaryKey(),
  employeeId: int("employeeId").notNull().references(() => employees.id).unique(),
  dependents: int("dependents").default(0).notNull(), // 扶養親族等の数
  useWithholdingTable: boolean("useWithholdingTable").default(true).notNull(), // 税額表を使うか
  fixedWithholdingTax: decimal("fixedWithholdingTax", { precision: 10, scale: 2 }).default("0").notNull(), // 固定額（税額表を使わない場合）
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type EmployeeTaxSetting = typeof employeeTaxSettings.$inferSelect;

/**
 * 従業員の市県民税設定（月次管理）
 * 毎年6月に更新される住民税を従業員・年月別に管理する
 * スプレッドシートの「計算マスタ市県民税」に対応
 */
export const employeeResidentTaxSettings = mysqlTable("employee_resident_tax_settings", { // DB table: employee_resident_tax_settings
  id: int("id").autoincrement().primaryKey(),
  employeeId: int("employeeId").notNull().references(() => employees.id),
  yearMonth: varchar("yearMonth", { length: 7 }).notNull(), // 対象年月 "YYYY-MM"（例: "2025-08"）
  monthlyAmount: decimal("monthlyAmount", { precision: 10, scale: 2 }).default("0").notNull(), // 月額住民税（円）
  note: text("note"), // 備考
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type EmployeeResidentTaxSetting = typeof employeeResidentTaxSettings.$inferSelect;

/**
 * 従業員の雇用保険設定
 * 適用有無と計算方式（料率 or 固定額）を管理する
 */
export const employeeEmploymentInsuranceSettings = mysqlTable("employee_employment_insurance_settings", {
  id: int("id").autoincrement().primaryKey(),
  employeeId: int("employeeId").notNull().references(() => employees.id).unique(),
  isApplicable: boolean("isApplicable").default(false).notNull(), // 雇用保険の適用有無
  effectiveFrom: date("effectiveFrom"), // 適用開始日（nullなら入社日から）
  calculationType: mysqlEnum("calculationType", ["rate", "fixed"]).default("rate").notNull(), // 料率計算 or 固定額
  rate: decimal("rate", { precision: 5, scale: 4 }).default("0.0060").notNull(), // 料率（デフォルト0.6%）
  fixedAmount: decimal("fixedAmount", { precision: 10, scale: 2 }).default("0").notNull(), // 固定額（円）
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type EmployeeEmploymentInsuranceSetting = typeof employeeEmploymentInsuranceSettings.$inferSelect;

/**
 * 従業員の社会保険設定（健康保険・厚生年金）
 * 適用有無・開始日・標準報酬月額等級を管理する
 */
export const employeeSocialInsuranceSettings = mysqlTable("employee_social_insurance_settings", {
  id: int("id").autoincrement().primaryKey(),
  employeeId: int("employeeId").notNull().references(() => employees.id).unique(),
  isHealthInsuranceApplicable: boolean("isHealthInsuranceApplicable").default(false).notNull(), // 健康保険適用有無
  healthInsuranceEffectiveFrom: date("healthInsuranceEffectiveFrom"), // 健康保険適用開始日
  isPensionApplicable: boolean("isPensionApplicable").default(false).notNull(), // 厚生年金適用有無
  pensionEffectiveFrom: date("pensionEffectiveFrom"), // 厚生年金適用開始日
  // 標準報酬月額等級（自動計算されるが手動上書き可能）
  standardMonthlyRemunerationOverride: int("standardMonthlyRemunerationOverride"), // nullなら自動計算
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type EmployeeSocialInsuranceSetting = typeof employeeSocialInsuranceSettings.$inferSelect;

/**
 * シフト申請テーブル
 * 従業員が「入れる日時（available）」または「入れない日（unavailable）」を申請する
 * 管理者が承認・却下・修正して確定シフトに反映する
 */
export const shiftRequests = mysqlTable("shift_requests", {
  id: int("id").autoincrement().primaryKey(),
  employeeId: int("employeeId").notNull().references(() => employees.id),
  requestType: mysqlEnum("requestType", ["available", "unavailable"]).notNull(), // available=出勤可能希望, unavailable=休み希望
  targetDate: date("targetDate").notNull(), // 対象日
  startTime: varchar("startTime", { length: 5 }), // 希望開始時刻 "HH:MM"（unavailableの場合はnull可）
  endTime: varchar("endTime", { length: 5 }), // 希望終了時刻 "HH:MM"（unavailableの場合はnull可）
  note: text("note"), // 従業員からのメモ
  status: mysqlEnum("status", ["pending", "approved", "rejected", "modified"]).default("pending").notNull(),
  adminNote: text("adminNote"), // 管理者からのコメント
  reviewedBy: int("reviewedBy").references(() => users.id), // 承認した管理者
  reviewedAt: timestamp("reviewedAt"), // 承認日時
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ShiftRequest = typeof shiftRequests.$inferSelect;
export type InsertShiftRequest = typeof shiftRequests.$inferInsert;

/**
 * 確定シフトテーブル
 * 管理者が確定したシフト（申請から作成 or 直接作成）
 */
export const shifts = mysqlTable("shifts", {
  id: int("id").autoincrement().primaryKey(),
  employeeId: int("employeeId").notNull().references(() => employees.id),
  shiftDate: date("shiftDate").notNull(), // シフト日
  startTime: varchar("startTime", { length: 5 }).notNull(), // 開始時刻 "HH:MM"
  endTime: varchar("endTime", { length: 5 }).notNull(), // 終了時刻 "HH:MM"
  breakMinutes: int("breakMinutes").default(60).notNull(), // 休憩時間（分）
  note: text("note"), // メモ
  sourceRequestId: int("sourceRequestId").references(() => shiftRequests.id), // 元の申請ID（nullなら直接作成）
  createdBy: int("createdBy").references(() => users.id),
  updatedBy: int("updatedBy").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Shift = typeof shifts.$inferSelect;
export type InsertShift = typeof shifts.$inferInsert;
