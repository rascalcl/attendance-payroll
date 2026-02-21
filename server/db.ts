import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  AttendanceRecord,
  Employee,
  InsertAttendanceRecord,
  InsertEmployee,
  InsertUser,
  PayrollRecord,
  attendanceRecords,
  employees,
  payrollRecords,
  payrollSettings,
  users,
} from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// ─── Users ───────────────────────────────────────────────────────────────────

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;

  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};

  const textFields = ["name", "email", "loginMethod"] as const;
  textFields.forEach((field) => {
    const value = user[field];
    if (value === undefined) return;
    const normalized = value ?? null;
    values[field] = normalized;
    updateSet[field] = normalized;
  });

  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  // 新規ユーザーのデフォルトロール設定（既存ユーザーのロールは上書きしない）
  if (user.role !== undefined) {
    values.role = user.role;
    // updateSet にはロールを含めない → 既存ユーザーのロールを保持
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    // オーナーも既存ロールを保持（管理者から降格させない）
  } else {
    values.role = "employee";
  }

  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();

  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getAllUsers() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(users).orderBy(users.name);
}

export async function updateUserRole(userId: number, role: "admin" | "accounting" | "display" | "employee" | "user") {
  const db = await getDb();
  if (!db) return;
  await db.update(users).set({ role }).where(eq(users.id, userId));
}

// ─── Employees ───────────────────────────────────────────────────────────────

export async function getAllEmployees() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(employees).where(eq(employees.isActive, true)).orderBy(employees.name);
}

export async function getEmployeeById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(employees).where(eq(employees.id, id)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getEmployeeByCode(code: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(employees).where(eq(employees.employeeCode, code)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getEmployeeByUserId(userId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(employees).where(eq(employees.userId, userId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function createEmployee(data: InsertEmployee) {
  const db = await getDb();
  if (!db) return;
  await db.insert(employees).values(data);
}

export async function updateEmployee(id: number, data: Partial<InsertEmployee>) {
  const db = await getDb();
  if (!db) return;
  await db.update(employees).set({ ...data, updatedAt: new Date() }).where(eq(employees.id, id));
}

export async function deleteEmployee(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.update(employees).set({ isActive: false }).where(eq(employees.id, id));
}

// ─── Attendance Records ───────────────────────────────────────────────────────

export async function getAttendanceRecords(employeeId?: number, yearMonth?: string) {
  const db = await getDb();
  if (!db) return [];

  const conditions = [];
  if (employeeId) conditions.push(eq(attendanceRecords.employeeId, employeeId));
  if (yearMonth) {
    const [year, month] = yearMonth.split("-").map(Number);
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0, 23, 59, 59);
    conditions.push(gte(attendanceRecords.checkIn, start));
    conditions.push(lte(attendanceRecords.checkIn, end));
  }

  const query = db
    .select({
      record: attendanceRecords,
      employee: employees,
    })
    .from(attendanceRecords)
    .leftJoin(employees, eq(attendanceRecords.employeeId, employees.id))
    .orderBy(desc(attendanceRecords.checkIn));

  if (conditions.length > 0) {
    return query.where(and(...conditions));
  }
  return query;
}

export async function getAttendanceRecordById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(attendanceRecords).where(eq(attendanceRecords.id, id)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function createAttendanceRecord(data: InsertAttendanceRecord) {
  const db = await getDb();
  if (!db) return;
  await db.insert(attendanceRecords).values(data);
}

export async function updateAttendanceRecord(id: number, data: Partial<InsertAttendanceRecord>) {
  const db = await getDb();
  if (!db) return;
  await db.update(attendanceRecords).set({ ...data, updatedAt: new Date() }).where(eq(attendanceRecords.id, id));
}

export async function deleteAttendanceRecord(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(attendanceRecords).where(eq(attendanceRecords.id, id));
}

/**
 * 当日の未クローズ出勤記録（checkOutがnull）を取得する
 */
export async function getOpenAttendanceRecord(employeeId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const today = new Date();
  const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0);
  const endOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59);
  const result = await db
    .select()
    .from(attendanceRecords)
    .where(
      and(
        eq(attendanceRecords.employeeId, employeeId),
        gte(attendanceRecords.checkIn, startOfDay),
        lte(attendanceRecords.checkIn, endOfDay),
        sql`${attendanceRecords.checkOut} IS NULL`
      )
    )
    .orderBy(desc(attendanceRecords.checkIn))
    .limit(1);
  return result.length > 0 ? result[0] : undefined;
}

/**
 * 当日の出勤記録（checkOutの有無に関わらず）が存在するか確認する
 */
export async function getTodayAttendanceRecord(employeeId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const today = new Date();
  const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0);
  const endOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59);
  const result = await db
    .select()
    .from(attendanceRecords)
    .where(
      and(
        eq(attendanceRecords.employeeId, employeeId),
        gte(attendanceRecords.checkIn, startOfDay),
        lte(attendanceRecords.checkIn, endOfDay)
      )
    )
    .orderBy(desc(attendanceRecords.checkIn))
    .limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getAttendanceCountByEmployee() {
  const db = await getDb();
  if (!db) return [];
  return db
    .select({
      employeeId: attendanceRecords.employeeId,
      count: sql<number>`count(*)`.as("count"),
    })
    .from(attendanceRecords)
    .groupBy(attendanceRecords.employeeId);
}

// ─── Payroll ──────────────────────────────────────────────────────────────────

export async function getPayrollSettings() {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(payrollSettings).limit(1);
  if (result.length > 0) return result[0];
  // デフォルト設定を作成
  await db.insert(payrollSettings).values({ closingDay: 25, overtimeThresholdMinutes: 480 });
  const created = await db.select().from(payrollSettings).limit(1);
  return created.length > 0 ? created[0] : null;
}

export async function updatePayrollSettings(data: { closingDay?: number; overtimeThresholdMinutes?: number }) {
  const db = await getDb();
  if (!db) return;
  const existing = await db.select().from(payrollSettings).limit(1);
  if (existing.length === 0) {
    await db.insert(payrollSettings).values({ closingDay: 25, overtimeThresholdMinutes: 480, ...data });
  } else {
    await db.update(payrollSettings).set(data).where(eq(payrollSettings.id, existing[0].id));
  }
}

export async function getPayrollRecords(employeeId?: number, yearMonth?: string) {
  const db = await getDb();
  if (!db) return [];

  const conditions = [];
  if (employeeId) conditions.push(eq(payrollRecords.employeeId, employeeId));
  if (yearMonth) conditions.push(eq(payrollRecords.yearMonth, yearMonth));

  const query = db
    .select({ record: payrollRecords, employee: employees })
    .from(payrollRecords)
    .leftJoin(employees, eq(payrollRecords.employeeId, employees.id))
    .orderBy(desc(payrollRecords.yearMonth));

  if (conditions.length > 0) {
    return query.where(and(...conditions));
  }
  return query;
}

export async function upsertPayrollRecord(data: {
  employeeId: number;
  yearMonth: string;
  workDays: number;
  normalWorkMinutes: number;
  overtimeMinutes: number;
  hourlyWage: number;
  normalWage: number;
  overtimeWage: number;
  transportationFee: number;
  adjustmentAmount: number;
  grossWage: number;
  residentTax: number;
  withholdingTax: number;
  employmentInsurance: number;
  healthInsurance: number;
  pensionInsurance: number;
  incomeTax: number;
  refund: number;
  yearEndAdjustment: number;
  totalDeduction: number;
  netWage: number;
  isConfirmed: boolean;
}) {
  const db = await getDb();
  if (!db) return;

  const strData = {
    ...data,
    hourlyWage: String(data.hourlyWage),
    normalWage: String(data.normalWage),
    overtimeWage: String(data.overtimeWage),
    transportationFee: String(data.transportationFee),
    adjustmentAmount: String(data.adjustmentAmount),
    grossWage: String(data.grossWage),
    residentTax: String(data.residentTax),
    withholdingTax: String(data.withholdingTax),
    employmentInsurance: String(data.employmentInsurance),
    healthInsurance: String(data.healthInsurance),
    pensionInsurance: String(data.pensionInsurance),
    incomeTax: String(data.incomeTax),
    refund: String(data.refund),
    yearEndAdjustment: String(data.yearEndAdjustment),
    totalDeduction: String(data.totalDeduction),
    netWage: String(data.netWage),
  };

  const existing = await db
    .select()
    .from(payrollRecords)
    .where(and(eq(payrollRecords.employeeId, data.employeeId), eq(payrollRecords.yearMonth, data.yearMonth)))
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(payrollRecords)
      .set({ ...strData, updatedAt: new Date() })
      .where(eq(payrollRecords.id, existing[0].id));
  } else {
    await db.insert(payrollRecords).values(strData);
  }
}

export async function getMonthlyPayrollSummary() {
  const db = await getDb();
  if (!db) return [];
  return db
    .select({
      yearMonth: payrollRecords.yearMonth,
      totalNetWage: sql<number>`SUM(CAST(${payrollRecords.netWage} AS DECIMAL(15,2)))`.as("totalNetWage"),
    })
    .from(payrollRecords)
    .groupBy(payrollRecords.yearMonth)
    .orderBy(payrollRecords.yearMonth);
}

/**
 * 出退勤記録から給与を計算する（未確定分）
 */
export async function calculatePayrollFromAttendance(employeeId: number, yearMonth: string) {
  const db = await getDb();
  if (!db) return null;

  const emp = await getEmployeeById(employeeId);
  if (!emp) return null;

  const [year, month] = yearMonth.split("-").map(Number);

  const settings = await getPayrollSettings();
  const overtimeThreshold = settings?.overtimeThresholdMinutes ?? 480;
  const closingDay = settings?.closingDay ?? 25;

  // 締日に基づく集計期間を計算
  // 例：2026-02で締日=25の場合、前月（26日）〜当月（25日）
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const start = new Date(prevYear, prevMonth - 1, closingDay + 1, 0, 0, 0);
  const end = new Date(year, month - 1, closingDay, 23, 59, 59);

  const records = await db
    .select()
    .from(attendanceRecords)
    .where(
      and(
        eq(attendanceRecords.employeeId, employeeId),
        gte(attendanceRecords.checkIn, start),
        lte(attendanceRecords.checkIn, end)
      )
    );

  let workDays = 0;
  let normalWorkMinutes = 0;
  let overtimeMinutes = 0;

  for (const rec of records) {
    if (!rec.checkOut) continue;
    workDays++;
    const totalMinutes = (rec.checkOut.getTime() - rec.checkIn.getTime()) / 60000 - (rec.breakMinutes ?? 60);
    const workMin = Math.max(0, totalMinutes);
    if (workMin > overtimeThreshold) {
      normalWorkMinutes += overtimeThreshold;
      overtimeMinutes += workMin - overtimeThreshold;
    } else {
      normalWorkMinutes += workMin;
    }
  }

  const hourlyWage = Number(emp.hourlyWage ?? 1000);
  const overtimeWageRate = Number(emp.overtimeWage ?? 1250);
  const normalWage = Math.floor((normalWorkMinutes / 60) * hourlyWage);
  const overtimeWage = Math.floor((overtimeMinutes / 60) * overtimeWageRate);
  const transportationFee = Number(emp.transportationFee ?? 0);
  const adjustmentAmount = Number(emp.adjustmentAmount ?? 0);
  const grossWage = normalWage + overtimeWage + transportationFee + adjustmentAmount;

  const residentTax = Number(emp.residentTax ?? 0);
  const withholdingTax = Number(emp.incomeTax ?? 0);
  const employmentInsurance = Number(emp.employmentInsurance ?? 0);
  const healthInsurance = Number(emp.healthInsurance ?? 0);
  const pensionInsurance = Number(emp.pensionInsurance ?? 0);
  const incomeTax = 0;
  const refund = 0;
  const yearEndAdjustment = Number(emp.yearEndAdjustment ?? 0);
  const totalDeduction = residentTax + withholdingTax + employmentInsurance + healthInsurance + pensionInsurance + incomeTax - refund - yearEndAdjustment;
  const netWage = grossWage - totalDeduction;

  return {
    employeeId,
    yearMonth,
    workDays,
    normalWorkMinutes,
    overtimeMinutes,
    hourlyWage,
    normalWage,
    overtimeWage,
    transportationFee,
    adjustmentAmount,
    grossWage,
    residentTax,
    withholdingTax,
    employmentInsurance,
    healthInsurance,
    pensionInsurance,
    incomeTax,
    refund,
    yearEndAdjustment,
    totalDeduction,
    netWage,
    isConfirmed: false,
  };
}
