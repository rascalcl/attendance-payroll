import { TRPCError } from "@trpc/server";
import { shiftRouter } from "./routers/shift";
import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { PREVIEW_ROLE_COOKIE, PREVIEW_EMPLOYEE_COOKIE, type PreviewRole } from "./_core/context";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import {
  calculatePayrollFromAttendance,
  createAttendanceRecord,
  createEmployee,
  deleteAttendanceRecord,
  deleteEmployee,
  getAllEmployees,
  getAllUsers,
  getAttendanceCountByEmployee,
  getAttendanceRecordById,
  getAttendanceRecords,
  getEmployeeByCode,
  getEmployeeById,
  getEmployeeByUserId,
  getMonthlyPayrollSummary,
  getOpenAttendanceRecord,
  getTodayAttendanceRecord,
  getPayrollRecords,
  getPayrollSettings,
  updateAttendanceRecord,
  updateEmployee,
  updatePayrollSettings,
  updateUserRole,
  upsertPayrollRecord,
  getWageHistories,
  addWageHistory,
  getTransportationSettings,
  upsertTransportationSetting,
  getPayrollAdjustments,
  addPayrollAdjustment,
  deletePayrollAdjustment,
  markAdjustmentApplied,
  bulkAddYearEndAdjustments,
  getEmployeeTaxSetting,
  upsertEmployeeTaxSetting,
  calculateWithholdingTax,
  getResidentTaxSetting,
  getAllResidentTaxSettings,
  upsertResidentTaxSetting,
  deleteResidentTaxSetting,
  getEmploymentInsuranceSetting,
  upsertEmploymentInsuranceSetting,
  getSocialInsuranceSetting,
  upsertSocialInsuranceSetting,
  getTerminatedEmployees,
} from "./db";
import { schedulePayrollCron } from "./payrollCron";

// ─── Middleware ───────────────────────────────────────────────────────────────

const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "管理者権限が必要です" });
  return next({ ctx });
});

const adminOrAccountingProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin" && ctx.user.role !== "accounting") {
    throw new TRPCError({ code: "FORBIDDEN", message: "管理者または経理権限が必要です" });
  }
  return next({ ctx });
});

// ─── App Router ───────────────────────────────────────────────────────────────

export const appRouter = router({
  system: systemRouter,

  auth: router({
    me: publicProcedure.query((opts) => {
      const { user, previewRole, previewEmployeeId } = opts.ctx;
      if (!user) return null;
      return {
        ...user,
        // previewRole中は実際のロールを上書きして返す
        role: previewRole ?? user.role,
        // プレビュー情報を付加
        previewRole: previewRole ?? null,
        previewEmployeeId: previewEmployeeId ?? null,
        isPreviewMode: previewRole !== null,
        actualRole: user.role,
      };
    }),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      // ログアウト時にプレビュークッキーもクリア
      ctx.res.clearCookie(PREVIEW_ROLE_COOKIE, { ...cookieOptions, maxAge: -1 });
      ctx.res.clearCookie(PREVIEW_EMPLOYEE_COOKIE, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),

    // プレビューロールの設定（管理者のみ）
    setPreviewRole: adminProcedure
      .input(z.object({
        role: z.enum(["employee", "accounting", "display"]).nullable(),
        employeeId: z.number().nullable().optional(),
      }))
      .mutation(({ ctx, input }) => {
        const cookieOptions = {
          ...getSessionCookieOptions(ctx.req),
          httpOnly: false, // フロントエンドから読み取り可能にする
          maxAge: 60 * 60 * 24, // 24時間
        };
        if (input.role === null) {
          // プレビュー解除
          ctx.res.clearCookie(PREVIEW_ROLE_COOKIE, cookieOptions);
          ctx.res.clearCookie(PREVIEW_EMPLOYEE_COOKIE, cookieOptions);
        } else {
          ctx.res.cookie(PREVIEW_ROLE_COOKIE, input.role, cookieOptions);
          if (input.employeeId != null) {
            ctx.res.cookie(PREVIEW_EMPLOYEE_COOKIE, String(input.employeeId), cookieOptions);
          } else {
            ctx.res.clearCookie(PREVIEW_EMPLOYEE_COOKIE, cookieOptions);
          }
        }
        return { success: true };
      }),
  }),

  // ─── Users ───────────────────────────────────────────────────────────
  users: router({
    list: adminProcedure.query(async () => {
      return getAllUsers();
    }),
    updateRole: adminProcedure
      .input(
        z.object({
          userId: z.number(),
          role: z.enum(["admin", "accounting", "display", "employee", "user"]),
        })
      )
      .mutation(async ({ input }) => {
        await updateUserRole(input.userId, input.role);
        return { success: true };
      }),
  }),

  // ─── Employees ───────────────────────────────────────────────────────
  employees: router({
    list: protectedProcedure.query(async () => {
      return getAllEmployees();
    }),

    listTerminated: adminProcedure.query(async () => {
      return getTerminatedEmployees();
    }),

    get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => {
      return getEmployeeById(input.id);
    }),

    getByCode: publicProcedure.input(z.object({ code: z.string() })).query(async ({ input }) => {
      return getEmployeeByCode(input.code);
    }),

    getMyEmployee: protectedProcedure.query(async ({ ctx }) => {
      // プレビュー中は指定従業員を返す
      if (ctx.previewEmployeeId != null) {
        return getEmployeeById(ctx.previewEmployeeId);
      }
      return getEmployeeByUserId(ctx.user.id);
    }),

    create: adminProcedure
      .input(
        z.object({
          employeeCode: z.string().min(1),
          name: z.string().min(1),
          email: z.string().email().optional().or(z.literal("")),
          phone: z.string().optional(),
          department: z.string().optional(),
          position: z.string().optional(),
          hourlyWage: z.number().optional(),
          overtimeWage: z.number().optional(),
          transportationFee: z.number().optional(),
          transportationDailyAmount: z.number().optional(),
          dependents: z.number().optional(),
          incomeTax: z.number().optional(),
          residentTax: z.number().optional(),
          employmentInsurance: z.number().optional(),
          healthInsurance: z.number().optional(),
          pensionInsurance: z.number().optional(),
          adjustmentAmount: z.number().optional(),
          yearEndAdjustment: z.number().optional(),
          userId: z.number().optional(),
          birthDate: z.string().nullable().optional(), // YYYY-MM-DD
          hireDate: z.string().nullable().optional(), // YYYY-MM-DD
        })
      )
      .mutation(async ({ ctx, input }) => {
        const emp = await createEmployee({
          ...input,
          birthDate: input.birthDate ? new Date(input.birthDate) : null,
          hireDate: input.hireDate ? new Date(input.hireDate) : null,
          hourlyWage: input.hourlyWage ? String(input.hourlyWage) : "1000",
          overtimeWage: input.overtimeWage ? String(input.overtimeWage) : "1250",
          transportationFee: input.transportationFee ? String(input.transportationFee) : "0",
          incomeTax: input.incomeTax ? String(input.incomeTax) : "0",
          residentTax: input.residentTax ? String(input.residentTax) : "0",
          employmentInsurance: input.employmentInsurance ? String(input.employmentInsurance) : "0",
          healthInsurance: input.healthInsurance ? String(input.healthInsurance) : "0",
          pensionInsurance: input.pensionInsurance ? String(input.pensionInsurance) : "0",
          adjustmentAmount: input.adjustmentAmount ? String(input.adjustmentAmount) : "0",
          yearEndAdjustment: input.yearEndAdjustment ? String(input.yearEndAdjustment) : "0",
        });
        // 時給履歴の初期レコードを自動作成
        if (emp && (input.hourlyWage || input.overtimeWage)) {
          await addWageHistory({
            employeeId: emp.id,
            wageType: "hourly",
            hourlyWage: input.hourlyWage ?? 1000,
            overtimeWageRate: input.overtimeWage ? (input.overtimeWage / (input.hourlyWage ?? 1000)) : 1.25,
            effectiveFrom: new Date().toISOString().split("T")[0],
            note: "初期設定",
            createdBy: ctx.user.id,
          });
        }
        // 交通費設定の初期レコードを自動作成
        if (emp && input.transportationDailyAmount) {
          await upsertTransportationSetting({
            employeeId: emp.id,
            distanceKm: 0,
            dailyAmount: input.transportationDailyAmount,
            effectiveFrom: new Date().toISOString().split("T")[0],
            note: "初期設定",
          });
        }
        // 扶養人数（源況徴収設定）の初期レコードを自動作成
        if (emp && input.dependents !== undefined) {
          await upsertEmployeeTaxSetting({
            employeeId: emp.id,
            dependents: input.dependents,
            useWithholdingTable: true,
            fixedWithholdingTax: 0,
          });
        }
        return { success: true };
      }),

    update: adminProcedure
      .input(
        z.object({
          id: z.number(),
          employeeCode: z.string().min(1).optional(),
          name: z.string().min(1).optional(),
          email: z.string().optional(),
          phone: z.string().optional(),
          department: z.string().optional(),
          position: z.string().optional(),
          hourlyWage: z.number().optional(),
          overtimeWage: z.number().optional(),
          transportationFee: z.number().optional(),
          incomeTax: z.number().optional(),
          residentTax: z.number().optional(),
          employmentInsurance: z.number().optional(),
          healthInsurance: z.number().optional(),
          pensionInsurance: z.number().optional(),
          adjustmentAmount: z.number().optional(),
          yearEndAdjustment: z.number().optional(),
          userId: z.number().optional().nullable(),
          birthDate: z.string().nullable().optional(), // YYYY-MM-DD
          hireDate: z.string().nullable().optional(), // YYYY-MM-DD
          terminationDate: z.string().nullable().optional(), // YYYY-MM-DD
        })
      )
      .mutation(async ({ input }) => {
        const { id, ...rest } = input;
        const updateData: Record<string, unknown> = {};
        if (rest.employeeCode !== undefined) updateData.employeeCode = rest.employeeCode;
        if (rest.name !== undefined) updateData.name = rest.name;
        if (rest.email !== undefined) updateData.email = rest.email;
        if (rest.phone !== undefined) updateData.phone = rest.phone;
        if (rest.department !== undefined) updateData.department = rest.department;
        if (rest.position !== undefined) updateData.position = rest.position;
        if (rest.hourlyWage !== undefined) updateData.hourlyWage = String(rest.hourlyWage);
        if (rest.overtimeWage !== undefined) updateData.overtimeWage = String(rest.overtimeWage);
        if (rest.transportationFee !== undefined) updateData.transportationFee = String(rest.transportationFee);
        if (rest.incomeTax !== undefined) updateData.incomeTax = String(rest.incomeTax);
        if (rest.residentTax !== undefined) updateData.residentTax = String(rest.residentTax);
        if (rest.employmentInsurance !== undefined) updateData.employmentInsurance = String(rest.employmentInsurance);
        if (rest.healthInsurance !== undefined) updateData.healthInsurance = String(rest.healthInsurance);
        if (rest.pensionInsurance !== undefined) updateData.pensionInsurance = String(rest.pensionInsurance);
        if (rest.adjustmentAmount !== undefined) updateData.adjustmentAmount = String(rest.adjustmentAmount);
        if (rest.yearEndAdjustment !== undefined) updateData.yearEndAdjustment = String(rest.yearEndAdjustment);
        if (rest.userId !== undefined) updateData.userId = rest.userId;
        if (rest.birthDate !== undefined) updateData.birthDate = rest.birthDate ? new Date(rest.birthDate) : null;
        if (rest.hireDate !== undefined) updateData.hireDate = rest.hireDate ? new Date(rest.hireDate) : null;
        if (rest.terminationDate !== undefined) updateData.terminationDate = rest.terminationDate ? new Date(rest.terminationDate) : null;
        await updateEmployee(id, updateData as any);
        return { success: true };
      }),

    delete: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
      await deleteEmployee(input.id);
      return { success: true };
    }),
  }),

  // ─── Attendance ───────────────────────────────────────────────────────
  attendance: router({
    list: protectedProcedure
      .input(
        z.object({
          employeeId: z.number().optional(),
          yearMonth: z.string().optional(),
        })
      )
      .query(async ({ ctx, input }) => {
        // プレビュー中：従業員ロールの場合は指定従業員のデータを返す
        if (ctx.previewRole === "employee" && ctx.previewEmployeeId != null) {
          return getAttendanceRecords(ctx.previewEmployeeId, input.yearMonth);
        }
        // 従業員は自分のデータのみ
        if (ctx.effectiveRole === "employee" || ctx.effectiveRole === "user") {
          const myEmployee = await getEmployeeByUserId(ctx.user.id);
          if (!myEmployee) return [];
          return getAttendanceRecords(myEmployee.id, input.yearMonth);
        }
        return getAttendanceRecords(input.employeeId, input.yearMonth);
      }),

    checkIn: protectedProcedure
      .input(
        z.object({
          employeeCode: z.string(),
          checkIn: z.date(),
          breakMinutes: z.number().default(60),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const employee = await getEmployeeByCode(input.employeeCode);
        if (!employee) throw new TRPCError({ code: "NOT_FOUND", message: "従業員が見つかりません" });

        // バリデーション：当日に既に出勤記録（未退勤）がある場合はエラー
        const existingOpen = await getOpenAttendanceRecord(employee.id);
        if (existingOpen) {
          throw new TRPCError({
            code: "CONFLICT",
            message: `${employee.name} は既に出勤中です。先に退勤を打刻してください。`,
          });
        }

        // バリデーション：当日に既に退勤済みの記録がある場合もエラー
        const todayRecord = await getTodayAttendanceRecord(employee.id);
        if (todayRecord && todayRecord.checkOut !== null) {
          throw new TRPCError({
            code: "CONFLICT",
            message: `${employee.name} は本日既に退勤済みです。二重出勤はできません。`,
          });
        }

        await createAttendanceRecord({
          employeeId: employee.id,
          checkIn: input.checkIn,
          breakMinutes: input.breakMinutes,
          createdBy: ctx.user.id,
        });
        return { success: true, employee };
      }),

    checkOut: protectedProcedure
      .input(
        z.object({
          employeeCode: z.string(),
          checkOut: z.date(),
          breakMinutes: z.number().default(60),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const employee = await getEmployeeByCode(input.employeeCode);
        if (!employee) throw new TRPCError({ code: "NOT_FOUND", message: "従業員が見つかりません" });

        // バリデーション：未クローズの出勤記録がない場合はエラー
        const openRecord = await getOpenAttendanceRecord(employee.id);
        if (!openRecord) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: `${employee.name} の出勤記録が見つかりません。先に出勤を打刻してください。`,
          });
        }

        const checkIn = openRecord.checkIn;
        const totalMinutes = (input.checkOut.getTime() - checkIn.getTime()) / 60000 - input.breakMinutes;
        const workMinutes = Math.max(0, Math.round(totalMinutes));

        await updateAttendanceRecord(openRecord.id, {
          checkOut: input.checkOut,
          breakMinutes: input.breakMinutes,
          workMinutes,
          updatedBy: ctx.user.id,
        });
        return { success: true, employee, workMinutes };
      }),

    update: adminProcedure
      .input(
        z.object({
          id: z.number(),
          checkIn: z.date().optional(),
          checkOut: z.date().optional().nullable(),
          breakMinutes: z.number().optional(),
          note: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const { id, ...rest } = input;
        const updateData: Record<string, unknown> = { updatedBy: ctx.user.id };
        if (rest.checkIn !== undefined) updateData.checkIn = rest.checkIn;
        if (rest.checkOut !== undefined) updateData.checkOut = rest.checkOut;
        if (rest.breakMinutes !== undefined) updateData.breakMinutes = rest.breakMinutes;
        if (rest.note !== undefined) updateData.note = rest.note;

        // workMinutes を再計算
        const record = await getAttendanceRecordById(id);
        if (record) {
          const checkIn = (rest.checkIn ?? record.checkIn) as Date;
          const checkOut = rest.checkOut !== undefined ? rest.checkOut : record.checkOut;
          const breakMin = rest.breakMinutes ?? record.breakMinutes ?? 60;
          if (checkOut) {
            const totalMin = (checkOut.getTime() - checkIn.getTime()) / 60000 - breakMin;
            updateData.workMinutes = Math.max(0, Math.round(totalMin));
          }
        }

        await updateAttendanceRecord(id, updateData as any);
        return { success: true };
      }),

    delete: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
      await deleteAttendanceRecord(input.id);
      return { success: true };
    }),

    countByEmployee: protectedProcedure.query(async () => {
      return getAttendanceCountByEmployee();
    }),

    // 本日の打刻状況：全従業員の本日出勤・退勤状況を取得
    todayStatus: protectedProcedure.query(async () => {
      const db_employees = await getAllEmployees();
      const statuses = await Promise.all(
        db_employees.map(async (emp) => {
          const openRecord = await getOpenAttendanceRecord(emp.id);
          const todayRecord = await getTodayAttendanceRecord(emp.id);
          let status: "absent" | "working" | "done" = "absent";
          let checkIn: Date | null = null;
          let checkOut: Date | null = null;
          if (openRecord) {
            status = "working";
            checkIn = openRecord.checkIn;
          } else if (todayRecord && todayRecord.checkOut) {
            status = "done";
            checkIn = todayRecord.checkIn;
            checkOut = todayRecord.checkOut;
          }
          return { employeeId: emp.id, employeeName: emp.name, status, checkIn, checkOut };
        })
      );
      return statuses;
    }),

    // 従業員自身の本日打刻状況を取得
    myTodayStatus: protectedProcedure.query(async ({ ctx }) => {
      const myEmployee = await getEmployeeByUserId(ctx.user.id);
      if (!myEmployee) return null;
      const openRecord = await getOpenAttendanceRecord(myEmployee.id);
      const todayRecord = await getTodayAttendanceRecord(myEmployee.id);
      let status: "absent" | "working" | "done" = "absent";
      let checkIn: Date | null = null;
      let checkOut: Date | null = null;
      if (openRecord) {
        status = "working";
        checkIn = openRecord.checkIn;
      } else if (todayRecord && todayRecord.checkOut) {
        status = "done";
        checkIn = todayRecord.checkIn;
        checkOut = todayRecord.checkOut;
      }
      return { status, checkIn, checkOut, employee: myEmployee };
    }),

    // 退勤前バリデーション：未クローズの出勤記録があるか確認
    validateCheckout: publicProcedure
      .input(z.object({ employeeCode: z.string() }))
      .query(async ({ input }) => {
        const employee = await getEmployeeByCode(input.employeeCode);
        if (!employee) {
          throw new TRPCError({ code: "NOT_FOUND", message: "従業員が見つかりません" });
        }
        const openRecord = await getOpenAttendanceRecord(employee.id);
        if (!openRecord) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: `${employee.name} の出勤記録が見つかりません。先に出勤を打刻してください。`,
          });
        }
        return { valid: true, employee, checkIn: openRecord.checkIn };
      }),
  }),

  // ─── Payroll ──────────────────────────────────────────────────────────
  payroll: router({
    settings: protectedProcedure.query(async () => {
      return getPayrollSettings();
    }),

    updateSettings: adminProcedure
      .input(
        z.object({
          closingDay: z.number().min(1).max(31).optional(),
          overtimeThresholdMinutes: z.number().optional(),
          autoCalcHour: z.number().min(0).max(23).optional(),
          prefecture: z.string().optional(),
          adminMemo: z.string().optional(),
        })
      )
      .mutation(async ({ input }) => {
        await updatePayrollSettings(input);
        // autoCalcHourが変更された場合はcronジョブを再スケジュール
        if (input.autoCalcHour !== undefined) {
          schedulePayrollCron(input.autoCalcHour);
        }
        return { success: true };
      }),

    calculate: adminOrAccountingProcedure
      .input(
        z.object({
          employeeId: z.number(),
          yearMonth: z.string(),
        })
      )
      .mutation(async ({ input }) => {
        const result = await calculatePayrollFromAttendance(input.employeeId, input.yearMonth);
        if (!result) throw new TRPCError({ code: "NOT_FOUND", message: "計算できませんでした" });
        await upsertPayrollRecord(result);
        return result;
      }),

    calculateAll: adminOrAccountingProcedure
      .input(z.object({ yearMonth: z.string() }))
      .mutation(async ({ input }) => {
        const allEmployees = await getAllEmployees();
        const results = [];
        for (const emp of allEmployees) {
          const result = await calculatePayrollFromAttendance(emp.id, input.yearMonth);
          if (result) {
            await upsertPayrollRecord(result);
            results.push(result);
          }
        }
        return { success: true, count: results.length };
      }),

    list: protectedProcedure
      .input(
        z.object({
          employeeId: z.number().optional(),
          yearMonth: z.string().optional(),
        })
      )
      .query(async ({ ctx, input }) => {
        // プレビュー中：従業員ロールの場合は指定従業員のデータを返す
        if (ctx.previewRole === "employee" && ctx.previewEmployeeId != null) {
          return getPayrollRecords(ctx.previewEmployeeId, input.yearMonth);
        }
        // 従業員は自分のデータのみ
        if (ctx.effectiveRole === "employee" || ctx.effectiveRole === "user") {
          const myEmployee = await getEmployeeByUserId(ctx.user.id);
          if (!myEmployee) return [];
          return getPayrollRecords(myEmployee.id, input.yearMonth);
        }
        return getPayrollRecords(input.employeeId, input.yearMonth);
      }),

    monthlySummary: adminOrAccountingProcedure
      .input(z.object({ fromYM: z.string().optional(), toYM: z.string().optional() }).optional())
      .query(async ({ input }) => {
        return getMonthlyPayrollSummary(input?.fromYM, input?.toYM);
      }),

    getMyPayslip: protectedProcedure
      .input(z.object({ yearMonth: z.string() }))
      .query(async ({ ctx, input }) => {
        // プレビュー中は指定従業員のデータを返す
        if (ctx.previewEmployeeId != null) {
          const previewEmployee = await getEmployeeById(ctx.previewEmployeeId);
          if (!previewEmployee) return null;
          const records = await getPayrollRecords(previewEmployee.id, input.yearMonth);
          return { record: records.length > 0 ? records[0] : null, employee: previewEmployee };
        }
        const myEmployee = await getEmployeeByUserId(ctx.user.id);
        if (!myEmployee) return null;
        const records = await getPayrollRecords(myEmployee.id, input.yearMonth);
        return { record: records.length > 0 ? records[0] : null, employee: myEmployee };
      }),
  }),

  // ─── Wage Settings ─────────────────────────────────────────────────────────
  wageSettings: router({
    /** 時給履歴一覧 */
    getHistories: adminOrAccountingProcedure
      .input(z.object({ employeeId: z.number() }))
      .query(async ({ input }) => {
        return getWageHistories(input.employeeId);
      }),

    /** 時給履歴を追加（過去データは変更しない） */
    addHistory: adminProcedure
      .input(
        z.object({
          employeeId: z.number(),
          wageType: z.enum(["hourly", "monthly"]),
          hourlyWage: z.number().min(0),
          overtimeWageRate: z.number().min(1).default(1.25),
          effectiveFrom: z.string(), // YYYY-MM-DD
          note: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        await addWageHistory({ ...input, createdBy: ctx.user.id });
        return { success: true };
      }),

    /** 交通費設定一覧 */
    getTransportation: adminOrAccountingProcedure
      .input(z.object({ employeeId: z.number() }))
      .query(async ({ input }) => {
        return getTransportationSettings(input.employeeId);
      }),

    /** 交通費設定を保存 */
    upsertTransportation: adminProcedure
      .input(
        z.object({
          employeeId: z.number(),
          distanceKm: z.number().min(0),
          dailyAmount: z.number().min(0),
          calculationType: z.enum(["daily", "monthly"]).default("daily"),
          effectiveFrom: z.string(), // YYYY-MM-DD
          note: z.string().optional(),
        })
      )
      .mutation(async ({ input }) => {
        await upsertTransportationSetting(input);
        return { success: true };
      }),

    /** 源泉徴収税額を計算（プレビュー用） */
    calculateWithholding: adminOrAccountingProcedure
      .input(
        z.object({
          grossWage: z.number(),
          dependents: z.number().min(0).default(0),
        })
      )
      .query(async ({ input }) => {
        const tax = await calculateWithholdingTax(input.grossWage, input.dependents);
        return { withholdingTax: tax };
      }),

    /** 従業員の税設定を取得 */
    getTaxSetting: adminOrAccountingProcedure
      .input(z.object({ employeeId: z.number() }))
      .query(async ({ input }) => {
        return getEmployeeTaxSetting(input.employeeId);
      }),

    /** 従業員の税設定を保存 */
    upsertTaxSetting: adminProcedure
      .input(
        z.object({
          employeeId: z.number(),
          dependents: z.number().min(0).default(0),
          useWithholdingTable: z.boolean().default(true),
          fixedWithholdingTax: z.number().min(0).default(0),
        })
      )
      .mutation(async ({ input }) => {
        await upsertEmployeeTaxSetting(input);
        return { success: true };
      }),
  }),

  // ─── Payroll Adjustments ───────────────────────────────────────────────────
  payrollAdjustments: router({
    /** 従業員の調整一覧 */
    list: adminOrAccountingProcedure
      .input(z.object({ employeeId: z.number() }))
      .query(async ({ input }) => {
        return getPayrollAdjustments(input.employeeId);
      }),

    /** 調整を追加 */
    add: adminProcedure
      .input(
        z.object({
          employeeId: z.number(),
          adjustmentType: z.enum(["refund", "surcharge"]),
          amount: z.number().min(0),
          reason: z.string().min(1),
          targetYearMonth: z.string(), // YYYY-MM
        })
      )
      .mutation(async ({ ctx, input }) => {
        await addPayrollAdjustment({ ...input, createdBy: ctx.user.id });
        return { success: true };
      }),

    /** 調整を削除（未適用のみ） */
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await deletePayrollAdjustment(input.id);
        return { success: true };
      }),

    /** 調整を適用済みにマーク */
     markApplied: adminProcedure
      .input(z.object({ id: z.number(), appliedYearMonth: z.string() }))
      .mutation(async ({ input }) => {
        await markAdjustmentApplied(input.id, input.appliedYearMonth);
        return { success: true };
      }),
  }),
  // ─── 市県民税設定 ─────  // ─── 市県民税設定 ─────────────────────────────────────────────────────
  residentTax: router({
    /** 市県民税設定を取得（年月指定時はその月のレコード、未指定時は最新） */
    get: protectedProcedure
      .input(z.object({ employeeId: z.number(), yearMonth: z.string().optional() }))
      .query(async ({ input }) => {
        return getResidentTaxSetting(input.employeeId, input.yearMonth);
      }),
    /** 従業員の市県民税設定を全件取得 */
    getAll: protectedProcedure
      .input(z.object({ employeeId: z.number() }))
      .query(async ({ input }) => {
        return getAllResidentTaxSettings(input.employeeId);
      }),
    /** 市県民税設定をupsert（年月単位） */
    upsert: adminProcedure
      .input(
        z.object({
          employeeId: z.number(),
          yearMonth: z.string().regex(/^\d{4}-\d{2}$/),
          monthlyAmount: z.number().min(0),
          note: z.string().optional(),
        })
      )
      .mutation(async ({ input }) => {
        await upsertResidentTaxSetting(input);
        return { success: true };
      }),
    /** 市県民税設定を一括 upsert（複数年月分） */
    upsertBulk: adminProcedure
      .input(
        z.object({
          employeeId: z.number(),
          entries: z.array(z.object({
            yearMonth: z.string().regex(/^\d{4}-\d{2}$/),
            monthlyAmount: z.number().min(0),
            note: z.string().optional(),
          })),
        })
      )
      .mutation(async ({ input }) => {
        for (const entry of input.entries) {
          await upsertResidentTaxSetting({ employeeId: input.employeeId, ...entry });
        }
        return { success: true, count: input.entries.length };
      }),
    /** 市県民税設定を削除（年月単位） */
    delete: adminProcedure
      .input(z.object({ employeeId: z.number(), yearMonth: z.string() }))
      .mutation(async ({ input }) => {
        await deleteResidentTaxSetting(input.employeeId, input.yearMonth);
        return { success: true };
      }),
  }),
  employmentInsurance: router({
    /** 雇用保険設定を取得 */
    get: protectedProcedure
      .input(z.object({ employeeId: z.number() }))
      .query(async ({ input }) => {
        return getEmploymentInsuranceSetting(input.employeeId);
      }),
    /** 雇用保険設定をupsert */
    upsert: adminProcedure
      .input(
        z.object({
          employeeId: z.number(),
          isApplicable: z.boolean(),
          calculationType: z.enum(["rate", "fixed"]),
          rate: z.number().min(0).max(1),
          fixedAmount: z.number().min(0),
        })
      )
      .mutation(async ({ input }) => {
        await upsertEmploymentInsuranceSetting(input);
        return { success: true };
      }),
  }),
  // ─── 社会保険設定 ────────────────────────────────────────────────────────────────────
  socialInsurance: router({
    /** 社会保険設定取得 */
    get: adminOrAccountingProcedure
      .input(z.object({ employeeId: z.number() }))
      .query(async ({ input }) => {
        return await getSocialInsuranceSetting(input.employeeId);
      }),
    /** 社会保険設定保存 */
    upsert: adminProcedure
      .input(
        z.object({
          employeeId: z.number(),
          isHealthInsuranceApplicable: z.boolean(),
          healthInsuranceEffectiveFrom: z.string().nullable().optional(), // YYYY-MM
          isPensionApplicable: z.boolean(),
          pensionEffectiveFrom: z.string().nullable().optional(), // YYYY-MM
          standardMonthlyRemunerationOverride: z.number().nullable().optional(),
        })
      )
      .mutation(async ({ input }) => {
        await upsertSocialInsuranceSetting(input);
        return { success: true };
      }),
  }),
  // ─── 年末調整管理 ────────────────────────────────────────────────────────────────────
  yearEndAdjustments: router({
    /** 年末調整一括登録 */
    bulkAdd: adminProcedure
      .input(
        z.object({
          items: z.array(
            z.object({
              employeeId: z.number(),
              adjustmentType: z.enum(["refund", "surcharge"]),
              amount: z.number().min(0),
              targetYearMonth: z.string(), // YYYY-MM
            })
          ),
        })
      )
      .mutation(async ({ ctx, input }) => {
        await bulkAddYearEndAdjustments(
          input.items.map((item) => ({ ...item, createdBy: ctx.user.id }))
        );
        return { success: true, count: input.items.length };
      }),
  }),
  shift: shiftRouter,
});
export type AppRouter = typeof appRouter;
