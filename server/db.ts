import { and, desc, eq, gte, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { createPool } from "mysql2";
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
  wageHistories,
  transportationSettings,
  payrollAdjustments,
  withholdingTaxTable,
  employeeTaxSettings,
  WageHistory,
  TransportationSetting,
  PayrollAdjustment,
  EmployeeTaxSetting,
  employeeResidentTaxSettings,
  EmployeeResidentTaxSetting,
  employeeEmploymentInsuranceSettings,
  EmployeeEmploymentInsuranceSetting,
  employeeSocialInsuranceSettings,
  EmployeeSocialInsuranceSetting,
} from "../drizzle/schema";
import { ENV } from "./_core/env";
import {
  calcHealthInsurance,
  calcPensionInsurance,
  calcEmploymentInsurance,
  calcStandardMonthlyRemuneration,
  isCareInsuranceApplicable,
  isInsuranceEffective,
} from "./insuranceCalc";

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      // timezone: 'Z' を指定してmysql2がTIMESTAMP値をUTCとして正しく解釈するようにする
      const pool = createPool({ uri: process.env.DATABASE_URL, timezone: 'Z' });
      _db = drizzle(pool);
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
  // terminationDate が null（退職日未設定）の社員のみ返す
  return db.select().from(employees)
    .where(and(eq(employees.isActive, true), isNull(employees.terminationDate)))
    .orderBy(employees.name);
}

export async function getTerminatedEmployees() {
  const db = await getDb();
  if (!db) return [];
  // terminationDate が設定されている退職者一覧
  return db.select().from(employees)
    .where(isNotNull(employees.terminationDate))
    .orderBy(desc(employees.terminationDate));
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
  const result = await db.insert(employees).values(data);
  // 従業員コードで従業員を取得して返却
  const created = await db.select().from(employees).where(eq(employees.employeeCode, data.employeeCode)).limit(1);
  return created[0] ?? null;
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
    // 締日ベースの集計期間: 前月(closingDay+1)日 〜 当月closingDay日 (JST基準)
    const settings = await getPayrollSettings();
    const closingDay = settings?.closingDay ?? 25;
    const [year, month] = yearMonth.split("-").map(Number);
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    // JST 00:00 = UTC 前日 15:00 (UTC-9h)
    const JST_OFFSET = 9 * 60 * 60 * 1000;
    const start = new Date(Date.UTC(prevYear, prevMonth - 1, closingDay + 1, 0, 0, 0) - JST_OFFSET);
    const end = new Date(Date.UTC(year, month - 1, closingDay, 23, 59, 59) - JST_OFFSET);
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

export async function updatePayrollSettings(data: { closingDay?: number; overtimeThresholdMinutes?: number; autoCalcHour?: number; prefecture?: string; adminMemo?: string }) {
  const db = await getDb();
  if (!db) return;
  const existing = await db.select().from(payrollSettings).limit(1);
  if (existing.length === 0) {
    await db.insert(payrollSettings).values({ closingDay: 25, overtimeThresholdMinutes: 480, autoCalcHour: 19, ...data });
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
  rawWorkMinutes?: number;
  rawNormalWorkMinutes?: number;
  rawOvertimeMinutes?: number;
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
  isConfirmed?: boolean;
  transportationNote?: string;
  withholdingNote?: string;
  adjustmentNote?: string;
}) {
  const db = await getDb();
  if (!db) return;

  const strData = {
    employeeId: data.employeeId,
    yearMonth: data.yearMonth,
    workDays: data.workDays,
    normalWorkMinutes: data.normalWorkMinutes,
    overtimeMinutes: data.overtimeMinutes,
    rawWorkMinutes: data.rawWorkMinutes ?? 0,
    rawNormalWorkMinutes: data.rawNormalWorkMinutes ?? 0,
    rawOvertimeMinutes: data.rawOvertimeMinutes ?? 0,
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
    transportationNote: data.transportationNote ?? null,
    withholdingNote: data.withholdingNote ?? null,
    adjustmentNote: data.adjustmentNote ?? null,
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

export async function getMonthlyPayrollSummary(fromYM?: string, toYM?: string) {
  const db = await getDb();
  if (!db) return [];
  const conditions = [];
  if (fromYM) conditions.push(gte(payrollRecords.yearMonth, fromYM));
  if (toYM) conditions.push(lte(payrollRecords.yearMonth, toYM));
  const query = db
    .select({
      yearMonth: payrollRecords.yearMonth,
      totalNetWage: sql<number>`SUM(CAST(${payrollRecords.netWage} AS DECIMAL(15,2)))`.as("totalNetWage"),
    })
    .from(payrollRecords)
    .groupBy(payrollRecords.yearMonth)
    .orderBy(payrollRecords.yearMonth);
  if (conditions.length > 0) {
    return query.where(and(...conditions));
  }
  return query;
}

/**
 * 出退勤記録から給与を計算する（未確定分）
 * - 時給履歴を参照し、集計期間の有効な時給を使用（過去データ不変）
 * - 交通費履歴を参照し、出勤日数×日額で計算
 * - 源況徴収税額表を自動適用（従業員の税設定に応じて）
 * - 調整（還付・追徴）を自動反映し、適用済みにマーク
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

  // 締日に基づく集計期間を計算 (JST基準)
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  // JST 00:00 = UTC 前日 15:00 (UTC-9h)
  const JST_OFFSET = 9 * 60 * 60 * 1000;
  const start = new Date(Date.UTC(prevYear, prevMonth - 1, closingDay + 1, 0, 0, 0) - JST_OFFSET);
  const end = new Date(Date.UTC(year, month - 1, closingDay, 23, 59, 59) - JST_OFFSET);

  // 集計期間の中間日の時給履歴を参照（期間中点で有効な時給を使用）
  const midPoint = new Date((start.getTime() + end.getTime()) / 2);
  const effectiveWage = await getEffectiveWage(employeeId, midPoint);
  const hourlyWage = effectiveWage
    ? Number(effectiveWage.hourlyWage)
    : Number(emp.hourlyWage ?? 1000);
  const overtimeWageRate = effectiveWage
    ? hourlyWage * Number(effectiveWage.overtimeWageRate)
    : Number(emp.overtimeWage ?? 1250);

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

  // 通常時間・残業時間をそれぞれ独立に15分単位で切り捨て
  const rawNormalWorkMinutes = normalWorkMinutes;
  const rawOvertimeMinutes = overtimeMinutes;
  const totalWorkMinutes = normalWorkMinutes + overtimeMinutes;
  normalWorkMinutes = Math.floor(normalWorkMinutes / 15) * 15;
  overtimeMinutes = Math.floor(overtimeMinutes / 15) * 15;

  const normalWage = Math.floor((normalWorkMinutes / 60) * hourlyWage);
  const overtimeWage = Math.floor((overtimeMinutes / 60) * overtimeWageRate);

  // 交通費：有効な交通費設定があれば出勤日数×日額、なければ従業員マスタの値
  const effectiveTransport = await getEffectiveTransportation(employeeId, midPoint);
  const transportationFee = effectiveTransport
    ? effectiveTransport.calculationType === "monthly"
      ? Number(effectiveTransport.dailyAmount) // 月額固定
      : workDays * Number(effectiveTransport.dailyAmount) // 日額×出勤日数
    : Number(emp.transportationFee ?? 0);

  // 調整額（還付・追徴）：対象年月の未適用調整を取得
  const pendingAdjustments = await getPendingAdjustments(employeeId, yearMonth);
  let adjustmentAmount = 0;
  let refundTotal = 0;
  for (const adj of pendingAdjustments) {
    if (adj.adjustmentType === "refund") {
      refundTotal += Number(adj.amount);
    } else {
      adjustmentAmount += Number(adj.amount);
    }
  }

  const grossWage = normalWage + overtimeWage + transportationFee;
  // 市県民税：専用設定テーブルがあればそちらを優先（対象年月指定）、なければ従業員マスタ
  const residentTaxSetting = await getResidentTaxSetting(employeeId, yearMonth);
  const residentTax = residentTaxSetting
    ? Number(residentTaxSetting.monthlyAmount)
    : Number(emp.residentTax ?? 0);
  // 雇用保険：専用設定テーブルがあればそちらを優先
  const empInsuranceSetting = await getEmploymentInsuranceSetting(employeeId);
  let employmentInsurance = Number(emp.employmentInsurance ?? 0);
  if (empInsuranceSetting) {
    const empEffective = isInsuranceEffective(empInsuranceSetting.effectiveFrom ?? null, yearMonth);
    if (!empInsuranceSetting.isApplicable || !empEffective) {
      employmentInsurance = 0;
    } else if (empInsuranceSetting.calculationType === "rate") {
      employmentInsurance = calcEmploymentInsurance(grossWage, Number(empInsuranceSetting.rate));
    } else {
      employmentInsurance = Number(empInsuranceSetting.fixedAmount);
    }
  }

  // 社会保険（健康保険・厚生年金）：専用設定テーブルがあれば自動計算
  const socialInsuranceSetting = await getSocialInsuranceSetting(employeeId);
  const prefecture = settings?.prefecture ?? "熊本";
  let healthInsurance = Number(emp.healthInsurance ?? 0);
  let pensionInsurance = Number(emp.pensionInsurance ?? 0);
  if (socialInsuranceSetting) {
    const standardMonthly = calcStandardMonthlyRemuneration(
      grossWage,
      socialInsuranceSetting.standardMonthlyRemunerationOverride ?? null
    );
    // 健康保険
    if (
      socialInsuranceSetting.isHealthInsuranceApplicable &&
      isInsuranceEffective(socialInsuranceSetting.healthInsuranceEffectiveFrom ?? null, yearMonth)
    ) {
      const careApplicable = isCareInsuranceApplicable(emp.birthDate ?? null, yearMonth);
      healthInsurance = calcHealthInsurance(standardMonthly, prefecture, careApplicable);
    } else {
      healthInsurance = 0;
    }
    // 厚生年金
    if (
      socialInsuranceSetting.isPensionApplicable &&
      isInsuranceEffective(socialInsuranceSetting.pensionEffectiveFrom ?? null, yearMonth)
    ) {
      pensionInsurance = calcPensionInsurance(standardMonthly);
    } else {
      pensionInsurance = 0;
    }
  }
  // 源泉徴収税：従業員の税設定に応じて自動計算または固定値
  const taxSetting = await getEmployeeTaxSetting(employeeId);
  let withholdingTax = 0;
  if (taxSetting) {
    if (taxSetting.useWithholdingTable) {
      // 社保控除後の給与額（簡易計算：社保合計を差し引いた額）
      const socialInsurance = employmentInsurance + healthInsurance + pensionInsurance;
      const taxableWage = Math.max(0, grossWage - socialInsurance);
      withholdingTax = await calculateWithholdingTax(taxableWage, taxSetting.dependents);
    } else {
      withholdingTax = Number(taxSetting.fixedWithholdingTax ?? 0);
    }
  } else {
    withholdingTax = Number(emp.incomeTax ?? 0);
  }

  const incomeTax = 0;
  const yearEndAdjustment = Number(emp.yearEndAdjustment ?? 0);
  const totalDeduction = residentTax + withholdingTax + employmentInsurance + healthInsurance + pensionInsurance + incomeTax + adjustmentAmount - refundTotal - yearEndAdjustment;
  const netWage = grossWage - totalDeduction;

  // 適用済みにマーク（給与計算実行時）
  for (const adj of pendingAdjustments) {
    await markAdjustmentApplied(adj.id, yearMonth);
  }

  // 内訳メモの生成
  let transportationNote = "";
  if (effectiveTransport) {
    if (effectiveTransport.calculationType === "monthly") {
      transportationNote = `月額固定 ¥${Number(effectiveTransport.dailyAmount).toLocaleString()}`;
    } else {
      transportationNote = `${workDays}日 × ¥${Number(effectiveTransport.dailyAmount).toLocaleString()}`;
    }
  } else if (Number(emp.transportationFee ?? 0) > 0) {
    transportationNote = `従業員マスタ設定値（固定）`;
  }

  let withholdingNote = "";
  if (taxSetting) {
    if (taxSetting.useWithholdingTable) {
      withholdingNote = `令和7年分源況徴収税額表 扶養${taxSetting.dependents}人`;
    } else {
      withholdingNote = `固定額設定`;
    }
  } else {
    withholdingNote = `従業員マスタ設定値（固定）`;
  }

  let adjustmentNote = "";
  if (pendingAdjustments.length > 0) {
    const parts = pendingAdjustments.map((adj) => {
      const typeLabel = adj.adjustmentType === "refund" ? "還付" : "追徴";
      return `${typeLabel}: ¥${Number(adj.amount).toLocaleString()} (${adj.reason})`;
    });
    adjustmentNote = parts.join(" / ");
  }

  return {
    employeeId,
    yearMonth,
    workDays,
    normalWorkMinutes,
    overtimeMinutes,
    rawWorkMinutes: totalWorkMinutes, // 15分切り捨て前の合計労働時間
    rawNormalWorkMinutes, // 15分切り捨て前の通常労働時間
    rawOvertimeMinutes, // 15分切り捨て前の残業時間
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
    refund: refundTotal,
    yearEndAdjustment,
    totalDeduction,
    netWage,
    isConfirmed: false,
    transportationNote,
    withholdingNote,
    adjustmentNote,
  };
}

// ─── Wage Histories ──────────────────────────────────────────────────────────

/** 従業員の時給履歴を取得（新しい順） */
export async function getWageHistories(employeeId: number): Promise<WageHistory[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(wageHistories)
    .where(eq(wageHistories.employeeId, employeeId))
    .orderBy(desc(wageHistories.effectiveFrom));
}

/** 指定日時点で有効な時給を取得 */
export async function getEffectiveWage(employeeId: number, targetDate: Date): Promise<WageHistory | null> {
  const db = await getDb();
  if (!db) return null;
  const results = await db
    .select()
    .from(wageHistories)
    .where(
      and(
        eq(wageHistories.employeeId, employeeId),
        lte(wageHistories.effectiveFrom, targetDate)
      )
    )
    .orderBy(desc(wageHistories.effectiveFrom))
    .limit(1);
  return results[0] ?? null;
}

/** 時給履歴を追加 */
export async function addWageHistory(data: {
  employeeId: number;
  wageType: "hourly" | "monthly";
  hourlyWage: number;
  overtimeWageRate: number;
  effectiveFrom: string;
  note?: string;
  createdBy?: number;
}) {
  const db = await getDb();
  if (!db) return;
  await db.insert(wageHistories).values({
    employeeId: data.employeeId,
    wageType: data.wageType,
    hourlyWage: String(data.hourlyWage),
    overtimeWageRate: String(data.overtimeWageRate),
    effectiveFrom: new Date(data.effectiveFrom),
    note: data.note ?? null,
    createdBy: data.createdBy ?? null,
  });
}

// ─── Transportation Settings ─────────────────────────────────────────────────

/** 従業員の交通費設定を取得（新しい順） */
export async function getTransportationSettings(employeeId: number): Promise<TransportationSetting[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(transportationSettings)
    .where(eq(transportationSettings.employeeId, employeeId))
    .orderBy(desc(transportationSettings.effectiveFrom));
}

/** 指定日時点で有効な交通費設定を取得 */
export async function getEffectiveTransportation(employeeId: number, targetDate: Date): Promise<TransportationSetting | null> {
  const db = await getDb();
  if (!db) return null;
  const results = await db
    .select()
    .from(transportationSettings)
    .where(
      and(
        eq(transportationSettings.employeeId, employeeId),
        lte(transportationSettings.effectiveFrom, targetDate)
      )
    )
    .orderBy(desc(transportationSettings.effectiveFrom))
    .limit(1);
  return results[0] ?? null;
}

/** 交通費設定を追加・更新 */
export async function upsertTransportationSetting(data: {
  employeeId: number;
  distanceKm: number;
  dailyAmount: number;
  calculationType?: "daily" | "monthly";
  effectiveFrom: string;
  note?: string;
}) {
  const db = await getDb();
  if (!db) return;
  // 同じ日付のレコードがあれば更新、なければ挿入
  const existing = await db
    .select()
    .from(transportationSettings)
    .where(
      and(
        eq(transportationSettings.employeeId, data.employeeId),
        eq(transportationSettings.effectiveFrom, new Date(data.effectiveFrom))
      )
    )
    .limit(1);
  
  if (existing.length > 0) {
    await db
      .update(transportationSettings)
      .set({
        distanceKm: String(data.distanceKm),
        dailyAmount: String(data.dailyAmount),
        calculationType: data.calculationType ?? "daily",
        note: data.note ?? null,
      })
      .where(eq(transportationSettings.id, existing[0].id));
  } else {
    await db.insert(transportationSettings).values({
      employeeId: data.employeeId,
      distanceKm: String(data.distanceKm),
      dailyAmount: String(data.dailyAmount),
      calculationType: data.calculationType ?? "daily",
      effectiveFrom: new Date(data.effectiveFrom),
      note: data.note ?? null,
    });
  }
}

// ─── Payroll Adjustments ─────────────────────────────────────────────────────

/** 従業員の給与調整（還付・追徴）一覧を取得 */
export async function getPayrollAdjustments(employeeId: number): Promise<PayrollAdjustment[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(payrollAdjustments)
    .where(eq(payrollAdjustments.employeeId, employeeId))
    .orderBy(desc(payrollAdjustments.createdAt));
}

/** 特定月の未適用調整を取得 */
export async function getPendingAdjustments(employeeId: number, yearMonth: string): Promise<PayrollAdjustment[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(payrollAdjustments)
    .where(
      and(
        eq(payrollAdjustments.employeeId, employeeId),
        eq(payrollAdjustments.targetYearMonth, yearMonth),
        sql`${payrollAdjustments.appliedYearMonth} IS NULL`
      )
    );
}

/** 給与調整を追加 */
export async function addPayrollAdjustment(data: {
  employeeId: number;
  adjustmentType: "refund" | "surcharge";
  amount: number;
  reason: string;
  targetYearMonth: string;
  createdBy?: number;
}) {
  const db = await getDb();
  if (!db) return;
  await db.insert(payrollAdjustments).values({
    ...data,
    amount: String(data.amount),
  });
}

/** 給与調整を適用済みにマーク */
export async function markAdjustmentApplied(adjustmentId: number, appliedYearMonth: string) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(payrollAdjustments)
    .set({ appliedYearMonth })
    .where(eq(payrollAdjustments.id, adjustmentId));
}

/** 給与調整を削除（未適用のみ） */
export async function deletePayrollAdjustment(adjustmentId: number) {
  const db = await getDb();
  if (!db) return;
  await db
    .delete(payrollAdjustments)
    .where(
      and(
        eq(payrollAdjustments.id, adjustmentId),
        sql`${payrollAdjustments.appliedYearMonth} IS NULL`
      )
    );
}

// ─── Withholding Tax Table ────────────────────────────────────────────────────

/**
 * 月額給与と扶養人数から源泉徴収税額を計算する
 * @param grossWage 社会保険料等控除後の月額給与
 * @param dependents 扶養親族等の数
 * @param fiscalYear 適用年度（省略時は最新年度を使用）
 */
export async function calculateWithholdingTax(
  grossWage: number,
  dependents: number,
  fiscalYear?: number
): Promise<number> {
  const db = await getDb();
  if (!db) return 0;

  // 最新の年度を取得
  let year = fiscalYear;
  if (!year) {
    const latest = await db
      .select({ fiscalYear: withholdingTaxTable.fiscalYear })
      .from(withholdingTaxTable)
      .orderBy(desc(withholdingTaxTable.fiscalYear))
      .limit(1);
    year = latest[0]?.fiscalYear ?? 2025;
  }

  // 88000円未満は3.063%
  if (grossWage < 88000) {
    return Math.floor(grossWage * 0.03063);
  }

  // 税額表から該当行を検索
  const rows = await db
    .select()
    .from(withholdingTaxTable)
    .where(
      and(
        eq(withholdingTaxTable.tableType, "monthly"),
        eq(withholdingTaxTable.fiscalYear, year),
        lte(withholdingTaxTable.minWage, grossWage),
        gte(withholdingTaxTable.maxWage, grossWage + 1) // maxWage > grossWage
      )
    )
    .limit(1);

  if (rows.length === 0) {
    // 740000円以上は別途計算（簡易計算）
    // 実際の税額表では740000円以上は別の計算式が必要
    // ここでは近似値として最後の行の値を使用
    const lastRow = await db
      .select()
      .from(withholdingTaxTable)
      .where(
        and(
          eq(withholdingTaxTable.tableType, "monthly"),
          eq(withholdingTaxTable.fiscalYear, year)
        )
      )
      .orderBy(desc(withholdingTaxTable.minWage))
      .limit(1);
    
    if (lastRow.length === 0) return 0;
    const dep = Math.min(dependents, 7);
    const depKey = dep >= 7 ? "dependents7plus" : (`dependents${dep}` as keyof typeof lastRow[0]);
    return Number(lastRow[0][depKey]) ?? 0;
  }

  const row = rows[0];
  const dep = Math.min(dependents, 7);
  const depKey = dep >= 7 ? "dependents7plus" : (`dependents${dep}` as keyof typeof row);
  return Number(row[depKey]) ?? 0;
}

// ─── Employee Tax Settings ────────────────────────────────────────────────────

/** 従業員の税設定を取得 */
export async function getEmployeeTaxSetting(employeeId: number): Promise<EmployeeTaxSetting | null> {
  const db = await getDb();
  if (!db) return null;
  const results = await db
    .select()
    .from(employeeTaxSettings)
    .where(eq(employeeTaxSettings.employeeId, employeeId))
    .limit(1);
  return results[0] ?? null;
}

/** 従業員の税設定を保存 */
export async function upsertEmployeeTaxSetting(data: {
  employeeId: number;
  dependents: number;
  useWithholdingTable: boolean;
  fixedWithholdingTax: number;
}) {
  const db = await getDb();
  if (!db) return;
  const existing = await getEmployeeTaxSetting(data.employeeId);
  if (existing) {
    await db
      .update(employeeTaxSettings)
      .set({
        dependents: data.dependents,
        useWithholdingTable: data.useWithholdingTable,
        fixedWithholdingTax: String(data.fixedWithholdingTax),
      })
      .where(eq(employeeTaxSettings.employeeId, data.employeeId));
  } else {
    await db.insert(employeeTaxSettings).values({
      ...data,
      fixedWithholdingTax: String(data.fixedWithholdingTax),
    });
  }
}

/** 年末調整：全従業員の過不足額を一括登録 */
export async function bulkAddYearEndAdjustments(
  items: Array<{
    employeeId: number;
    adjustmentType: "refund" | "surcharge";
    amount: number;
    targetYearMonth: string;
    createdBy?: number;
  }>
) {
  const db = await getDb();
  if (!db || items.length === 0) return;
  await db.insert(payrollAdjustments).values(
    items.map((item) => ({
      ...item,
      amount: String(item.amount),
      reason: "年末調整",
    }))
  );
}

// ─── 市県民税設定 ──// ─── 市県民税設定 ─────────────────────────────────────────────
/** 従業員・年月の市県民税設定を取得（指定年月のレコード） */
export async function getResidentTaxSetting(
  employeeId: number,
  yearMonth?: string
): Promise<EmployeeResidentTaxSetting | null> {
  const db = await getDb();
  if (!db) return null;
  if (yearMonth) {
    const rows = await db
      .select()
      .from(employeeResidentTaxSettings)
      .where(
        and(
          eq(employeeResidentTaxSettings.employeeId, employeeId),
          eq(employeeResidentTaxSettings.yearMonth, yearMonth)
        )
      )
      .limit(1);
    return rows[0] ?? null;
  }
  // yearMonth未指定の場合は最新のレコードを返す
  const rows = await db
    .select()
    .from(employeeResidentTaxSettings)
    .where(eq(employeeResidentTaxSettings.employeeId, employeeId))
    .orderBy(desc(employeeResidentTaxSettings.yearMonth))
    .limit(1);
  return rows[0] ?? null;
}

/** 従業員の市県民税設定を全件取得 */
export async function getAllResidentTaxSettings(
  employeeId: number
): Promise<EmployeeResidentTaxSetting[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(employeeResidentTaxSettings)
    .where(eq(employeeResidentTaxSettings.employeeId, employeeId))
    .orderBy(desc(employeeResidentTaxSettings.yearMonth));
}

/** 従業員の市県民税設定をupsert（年月単位） */
export async function upsertResidentTaxSetting(data: {
  employeeId: number;
  yearMonth: string;
  monthlyAmount: number;
  note?: string;
}) {
  const db = await getDb();
  if (!db) return;
  const existing = await getResidentTaxSetting(data.employeeId, data.yearMonth);
  if (existing) {
    await db
      .update(employeeResidentTaxSettings)
      .set({
        monthlyAmount: String(data.monthlyAmount),
        note: data.note ?? null,
      })
      .where(
        and(
          eq(employeeResidentTaxSettings.employeeId, data.employeeId),
          eq(employeeResidentTaxSettings.yearMonth, data.yearMonth)
        )
      );
  } else {
    await db.insert(employeeResidentTaxSettings).values({
      employeeId: data.employeeId,
      yearMonth: data.yearMonth,
      monthlyAmount: String(data.monthlyAmount),
      note: data.note ?? null,
    });
  }
}

/** 従業員の市県民税設定を削除（年月単位） */
export async function deleteResidentTaxSetting(
  employeeId: number,
  yearMonth: string
) {
  const db = await getDb();
  if (!db) return;
  await db
    .delete(employeeResidentTaxSettings)
    .where(
      and(
        eq(employeeResidentTaxSettings.employeeId, employeeId),
        eq(employeeResidentTaxSettings.yearMonth, yearMonth)
      )
    );
}

// ─── 社会保険設定（健康保険・厚生年金）────────────────────────────────────────
/** 従業員の社会保険設定を取得 */
export async function getSocialInsuranceSetting(employeeId: number): Promise<EmployeeSocialInsuranceSetting | null> {
  const db = await getDb();
  if (!db) return null;
  const rows = await db
    .select()
    .from(employeeSocialInsuranceSettings)
    .where(eq(employeeSocialInsuranceSettings.employeeId, employeeId))
    .limit(1);
  return rows[0] ?? null;
}

/** 従業員の社会保険設定をupsert */
export async function upsertSocialInsuranceSetting(data: {
  employeeId: number;
  isHealthInsuranceApplicable: boolean;
  healthInsuranceEffectiveFrom?: string | null;
  isPensionApplicable: boolean;
  pensionEffectiveFrom?: string | null;
  standardMonthlyRemunerationOverride?: number | null;
}) {
  const db = await getDb();
  if (!db) return;
  const existing = await getSocialInsuranceSetting(data.employeeId);
  const setData = {
    isHealthInsuranceApplicable: data.isHealthInsuranceApplicable,
    healthInsuranceEffectiveFrom: data.healthInsuranceEffectiveFrom ? new Date(data.healthInsuranceEffectiveFrom) : null,
    isPensionApplicable: data.isPensionApplicable,
    pensionEffectiveFrom: data.pensionEffectiveFrom ? new Date(data.pensionEffectiveFrom) : null,
    standardMonthlyRemunerationOverride: data.standardMonthlyRemunerationOverride ?? null,
  };
  if (existing) {
    await db
      .update(employeeSocialInsuranceSettings)
      .set(setData)
      .where(eq(employeeSocialInsuranceSettings.employeeId, data.employeeId));
  } else {
    await db.insert(employeeSocialInsuranceSettings).values({
      employeeId: data.employeeId,
      ...setData,
    });
  }
}

// ─── 雇用保険設定 ─────────────────────────────────────────────────────────────
/** 従業員の雇用保険設定を取得 */
export async function getEmploymentInsuranceSetting(employeeId: number): Promise<EmployeeEmploymentInsuranceSetting | null> {
  const db = await getDb();
  if (!db) return null;
  const rows = await db
    .select()
    .from(employeeEmploymentInsuranceSettings)
    .where(eq(employeeEmploymentInsuranceSettings.employeeId, employeeId))
    .limit(1);
  return rows[0] ?? null;
}

/** 従業員の雇用保険設定をupsert */
export async function upsertEmploymentInsuranceSetting(data: {
  employeeId: number;
  isApplicable: boolean;
  calculationType: "rate" | "fixed";
  rate: number;
  fixedAmount: number;
}) {
  const db = await getDb();
  if (!db) return;
  const existing = await getEmploymentInsuranceSetting(data.employeeId);
  if (existing) {
    await db
      .update(employeeEmploymentInsuranceSettings)
      .set({
        isApplicable: data.isApplicable,
        calculationType: data.calculationType,
        rate: String(data.rate),
        fixedAmount: String(data.fixedAmount),
      })
      .where(eq(employeeEmploymentInsuranceSettings.employeeId, data.employeeId));
  } else {
    await db.insert(employeeEmploymentInsuranceSettings).values({
      employeeId: data.employeeId,
      isApplicable: data.isApplicable,
      calculationType: data.calculationType,
      rate: String(data.rate),
      fixedAmount: String(data.fixedAmount),
    });
  }
}

// ─── Shift Management ────────────────────────────────────────────────────────

import { shiftRequests, shifts, ShiftRequest, Shift } from "../drizzle/schema";

export async function getShiftRequests(opts: {
  employeeId?: number;
  yearMonth?: string;
  status?: "pending" | "approved" | "rejected" | "modified";
}) {
  const db = await getDb();
  if (!db) return [];

  const conditions: ReturnType<typeof sql>[] = [];
  if (opts.employeeId !== undefined) {
    conditions.push(sql`${shiftRequests.employeeId} = ${opts.employeeId}`);
  }
  if (opts.status) {
    conditions.push(sql`${shiftRequests.status} = ${opts.status}`);
  }
  if (opts.yearMonth) {
    const [year, month] = opts.yearMonth.split("-").map(Number);
    const firstDay = `${opts.yearMonth}-01`;
    const lastDay = new Date(year, month, 0).toISOString().split("T")[0];
    conditions.push(sql`${shiftRequests.targetDate} >= ${firstDay}`);
    conditions.push(sql`${shiftRequests.targetDate} <= ${lastDay}`);
  }

  return db
    .select({
      id: shiftRequests.id,
      employeeId: shiftRequests.employeeId,
      requestType: shiftRequests.requestType,
      targetDate: shiftRequests.targetDate,
      startTime: shiftRequests.startTime,
      endTime: shiftRequests.endTime,
      note: shiftRequests.note,
      status: shiftRequests.status,
      adminNote: shiftRequests.adminNote,
      reviewedBy: shiftRequests.reviewedBy,
      reviewedAt: shiftRequests.reviewedAt,
      createdAt: shiftRequests.createdAt,
      updatedAt: shiftRequests.updatedAt,
      employeeName: employees.name,
      employeeCode: employees.employeeCode,
    })
    .from(shiftRequests)
    .leftJoin(employees, eq(shiftRequests.employeeId, employees.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(shiftRequests.targetDate));
}

export async function createShiftRequest(data: {
  employeeId: number;
  requestType: "available" | "unavailable";
  targetDate: string;
  startTime?: string | null;
  endTime?: string | null;
  note?: string | null;
}) {
  const db = await getDb();
  if (!db) return;
  await db.insert(shiftRequests).values({
    employeeId: data.employeeId,
    requestType: data.requestType,
    targetDate: new Date(data.targetDate),
    startTime: data.startTime ?? null,
    endTime: data.endTime ?? null,
    note: data.note ?? null,
    status: "pending",
  });
}

export async function getShiftRequestById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select().from(shiftRequests).where(eq(shiftRequests.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function updateShiftRequest(id: number, data: Partial<{
  status: "pending" | "approved" | "rejected" | "modified";
  adminNote: string | null;
  reviewedBy: number;
  reviewedAt: Date;
  startTime: string | null;
  endTime: string | null;
}>) {
  const db = await getDb();
  if (!db) return;
  await db.update(shiftRequests).set(data).where(eq(shiftRequests.id, id));
}

export async function deleteShiftRequest(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(shiftRequests).where(eq(shiftRequests.id, id));
}

export async function getShifts(opts: {
  employeeId?: number;
  yearMonth?: string;
}) {
  const db = await getDb();
  if (!db) return [];

  const conditions: ReturnType<typeof sql>[] = [];
  if (opts.employeeId !== undefined) {
    conditions.push(sql`${shifts.employeeId} = ${opts.employeeId}`);
  }
  if (opts.yearMonth) {
    const [year, month] = opts.yearMonth.split("-").map(Number);
    const firstDay = `${opts.yearMonth}-01`;
    const lastDay = new Date(year, month, 0).toISOString().split("T")[0];
    conditions.push(sql`${shifts.shiftDate} >= ${firstDay}`);
    conditions.push(sql`${shifts.shiftDate} <= ${lastDay}`);
  }

  return db
    .select({
      id: shifts.id,
      employeeId: shifts.employeeId,
      shiftDate: shifts.shiftDate,
      startTime: shifts.startTime,
      endTime: shifts.endTime,
      breakMinutes: shifts.breakMinutes,
      note: shifts.note,
      sourceRequestId: shifts.sourceRequestId,
      createdAt: shifts.createdAt,
      updatedAt: shifts.updatedAt,
      employeeName: employees.name,
      employeeCode: employees.employeeCode,
    })
    .from(shifts)
    .leftJoin(employees, eq(shifts.employeeId, employees.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(shifts.shiftDate);
}

export async function createShift(data: {
  employeeId: number;
  shiftDate: string;
  startTime: string;
  endTime: string;
  breakMinutes?: number;
  note?: string | null;
  sourceRequestId?: number | null;
  createdBy?: number | null;
}) {
  const db = await getDb();
  if (!db) return;
  await db.insert(shifts).values({
    employeeId: data.employeeId,
    shiftDate: new Date(data.shiftDate),
    startTime: data.startTime,
    endTime: data.endTime,
    breakMinutes: data.breakMinutes ?? 60,
    note: data.note ?? null,
    sourceRequestId: data.sourceRequestId ?? null,
    createdBy: data.createdBy ?? null,
  });
}

export async function updateShift(id: number, data: Partial<{
  startTime: string;
  endTime: string;
  breakMinutes: number;
  note: string | null;
  updatedBy: number;
}>) {
  const db = await getDb();
  if (!db) return;
  await db.update(shifts).set(data).where(eq(shifts.id, id));
}

export async function deleteShift(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(shifts).where(eq(shifts.id, id));
}
