import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../_core/trpc";
import {
  getShiftRequests,
  createShiftRequest,
  getShiftRequestById,
  updateShiftRequest,
  deleteShiftRequest,
  getShifts,
  createShift,
  updateShift,
  deleteShift,
  getEmployeeByUserId,
} from "../db";

export const shiftRouter = router({
  /** 申請一覧取得（管理者：全員、従業員：自分のみ） */
  listRequests: protectedProcedure
    .input(z.object({
      yearMonth: z.string().optional(),
      status: z.enum(["pending", "approved", "rejected", "modified"]).optional(),
    }))
    .query(async ({ ctx, input }) => {
      const user = ctx.user;
      let employeeId: number | undefined;

      // プレビュー中：従業員ロールの場合は指定従業員のデータを返す
      if (ctx.previewRole === "employee" && ctx.previewEmployeeId != null) {
        employeeId = ctx.previewEmployeeId;
      } else if (ctx.effectiveRole !== "admin") {
        const emp = await getEmployeeByUserId(user.id);
        if (!emp) return [];
        employeeId = emp.id;
      }

      return getShiftRequests({
        employeeId,
        yearMonth: input.yearMonth,
        status: input.status,
      });
    }),

  /** 申請作成（従業員・管理者） */
  createRequest: protectedProcedure
    .input(z.object({
      employeeId: z.number().optional(),
      requestType: z.enum(["available", "unavailable"]),
      targetDate: z.string(),
      startTime: z.string().optional(),
      endTime: z.string().optional(),
      note: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const user = ctx.user;
      let empId = input.employeeId;

      if (!empId) {
        // プレビュー中（管理者が従業員ロールをプレビュー）の場合はpreviewEmployeeIdを使用
        if (ctx.previewRole === "employee" && ctx.previewEmployeeId != null) {
          empId = ctx.previewEmployeeId;
        } else {
          const emp = await getEmployeeByUserId(user.id);
          if (!emp) throw new TRPCError({ code: "NOT_FOUND", message: "従業員情報が見つかりません" });
          empId = emp.id;
        }
      } else if (user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "管理者のみ代理申請できます" });
      }

      await createShiftRequest({
        employeeId: empId,
        requestType: input.requestType,
        targetDate: input.targetDate,
        startTime: input.startTime ?? null,
        endTime: input.endTime ?? null,
        note: input.note ?? null,
      });

      return { success: true };
    }),

  /** 申請の承認・却下・修正（管理者のみ） */
  reviewRequest: protectedProcedure
    .input(z.object({
      requestId: z.number(),
      action: z.enum(["approve", "reject", "modify"]),
      adminNote: z.string().optional(),
      modifiedStartTime: z.string().optional(),
      modifiedEndTime: z.string().optional(),
      createShiftOnApprove: z.boolean().default(false),
      breakMinutes: z.number().default(60),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "管理者のみ承認できます" });
      }

      const req = await getShiftRequestById(input.requestId);
      if (!req) throw new TRPCError({ code: "NOT_FOUND", message: "申請が見つかりません" });

      const statusMap = { approve: "approved", reject: "rejected", modify: "modified" } as const;
      const newStatus = statusMap[input.action];

      const updateData: Parameters<typeof updateShiftRequest>[1] = {
        status: newStatus,
        adminNote: input.adminNote ?? null,
        reviewedBy: ctx.user.id,
        reviewedAt: new Date(),
      };

      if (input.action === "modify" && input.modifiedStartTime) {
        updateData.startTime = input.modifiedStartTime;
        updateData.endTime = input.modifiedEndTime ?? null;
      }

      await updateShiftRequest(input.requestId, updateData);

      // 承認または修正の場合、確定シフトを作成
      if (input.createShiftOnApprove && (input.action === "approve" || input.action === "modify")) {
        const startTime = input.action === "modify"
          ? (input.modifiedStartTime ?? req.startTime)
          : req.startTime;
        const endTime = input.action === "modify"
          ? (input.modifiedEndTime ?? req.endTime)
          : req.endTime;

        if (startTime && endTime) {
          const dateStr = typeof req.targetDate === "string"
            ? req.targetDate
            : (req.targetDate as Date).toISOString().split("T")[0];

          await createShift({
            employeeId: req.employeeId,
            shiftDate: dateStr,
            startTime,
            endTime,
            breakMinutes: input.breakMinutes,
            sourceRequestId: input.requestId,
            createdBy: ctx.user.id,
          });
        }
      }

      return { success: true };
    }),

  /** 申請削除（自分のpending申請のみ、管理者は全件） */
  deleteRequest: protectedProcedure
    .input(z.object({ requestId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const req = await getShiftRequestById(input.requestId);
      if (!req) throw new TRPCError({ code: "NOT_FOUND" });

      if (ctx.user.role !== "admin") {
        // プレビュー中は指定従業員で確認、それ以外は自分の従業員情報で確認
        let empId: number | null = null;
        if (ctx.previewRole === "employee" && ctx.previewEmployeeId != null) {
          empId = ctx.previewEmployeeId;
        } else {
          const emp = await getEmployeeByUserId(ctx.user.id);
          empId = emp?.id ?? null;
        }
        if (!empId || req.employeeId !== empId) {
          throw new TRPCError({ code: "FORBIDDEN" });
        }
        if (req.status !== "pending") {
          throw new TRPCError({ code: "FORBIDDEN", message: "承認済みの申請は削除できません" });
        }
      }

      await deleteShiftRequest(input.requestId);
      return { success: true };
    }),

  /** 確定シフト一覧取得 */
  listShifts: protectedProcedure
    .input(z.object({
      yearMonth: z.string().optional(),
      employeeId: z.number().optional(),
    }))
    .query(async ({ ctx, input }) => {
      let empId = input.employeeId;

      // プレビュー中：従業員ロールの場合は指定従業員のデータを返す
      if (ctx.previewRole === "employee" && ctx.previewEmployeeId != null) {
        empId = ctx.previewEmployeeId;
      } else if (ctx.effectiveRole !== "admin" && !empId) {
        const emp = await getEmployeeByUserId(ctx.user.id);
        if (!emp) return [];
        empId = emp.id;
      }

      return getShifts({
        employeeId: empId,
        yearMonth: input.yearMonth,
      });
    }),

  /** 確定シフト作成（管理者のみ・直接作成） */
  createShift: protectedProcedure
    .input(z.object({
      employeeId: z.number(),
      shiftDate: z.string(),
      startTime: z.string(),
      endTime: z.string(),
      breakMinutes: z.number().default(60),
      note: z.string().optional(),
      sourceRequestId: z.number().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "管理者のみシフトを作成できます" });
      }

      await createShift({
        employeeId: input.employeeId,
        shiftDate: input.shiftDate,
        startTime: input.startTime,
        endTime: input.endTime,
        breakMinutes: input.breakMinutes,
        note: input.note ?? null,
        sourceRequestId: input.sourceRequestId ?? null,
        createdBy: ctx.user.id,
      });

      return { success: true };
    }),

  /** 確定シフト更新（管理者のみ） */
  updateShift: protectedProcedure
    .input(z.object({
      shiftId: z.number(),
      startTime: z.string().optional(),
      endTime: z.string().optional(),
      breakMinutes: z.number().optional(),
      note: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      const { shiftId, ...updateData } = input;
      await updateShift(shiftId, { ...updateData, updatedBy: ctx.user.id });
      return { success: true };
    }),

  /** 確定シフト削除（管理者のみ） */
  deleteShift: protectedProcedure
    .input(z.object({ shiftId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      await deleteShift(input.shiftId);
      return { success: true };
    }),

  /** 自分の従業員IDを取得（従業員ロール用） */
  getMyEmployee: protectedProcedure
    .query(async ({ ctx }) => {
      const emp = await getEmployeeByUserId(ctx.user.id);
      return emp ?? null;
    }),
});
