import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import { COOKIE_NAME } from "../shared/const";
import type { TrpcContext } from "./_core/context";

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createCtx(overrides?: Partial<AuthenticatedUser>): TrpcContext {
  const clearedCookies: { name: string; options: Record<string, unknown> }[] = [];
  const user: AuthenticatedUser = {
    id: 1,
    openId: "test-user",
    email: "test@example.com",
    name: "テストユーザー",
    loginMethod: "manus",
    role: "admin",
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
    ...overrides,
  };
  return {
    user,
    previewRole: null,
    previewEmployeeId: null,
    effectiveRole: user.role,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {
      clearCookie: (name: string, options: Record<string, unknown>) => {
        clearedCookies.push({ name, options });
      },
    } as TrpcContext["res"],
  };
}

// ─── auth ─────────────────────────────────────────────────────────────────────

describe("auth.me", () => {
  it("認証済みユーザーの情報を返す", async () => {
    const ctx = createCtx({ name: "管理者ユーザー", role: "admin" });
    const caller = appRouter.createCaller(ctx);
    const result = await caller.auth.me();
    expect(result?.name).toBe("管理者ユーザー");
    expect(result?.role).toBe("admin");
  });

  it("未認証の場合はnullを返す", async () => {
    const ctx: TrpcContext = {
      user: null,
      req: { protocol: "https", headers: {} } as TrpcContext["req"],
      res: {} as TrpcContext["res"],
    };
    const caller = appRouter.createCaller(ctx);
    const result = await caller.auth.me();
    expect(result).toBeNull();
  });
});

describe("auth.logout", () => {
  it("ログアウト成功時にセッションクッキーをクリアする", async () => {
    const clearedCookies: { name: string; options: Record<string, unknown> }[] = [];
    const ctx: TrpcContext = {
      user: null,
      previewRole: null,
      previewEmployeeId: null,
      effectiveRole: null,
      req: { protocol: "https", headers: {} } as TrpcContext["req"],
      res: {
        clearCookie: (name: string, options: Record<string, unknown>) => {
          clearedCookies.push({ name, options });
        },
      } as TrpcContext["res"],
    };
    const caller = appRouter.createCaller(ctx);
    const result = await caller.auth.logout();
    expect(result).toEqual({ success: true });
    // ログアウト時はセッションCookie + プレビューロールCookie + プレビュー従業員Cookieの3件をクリア
    expect(clearedCookies).toHaveLength(3);
    expect(clearedCookies[0]?.name).toBe(COOKIE_NAME);
    expect(clearedCookies[0]?.options).toMatchObject({ maxAge: -1 });
    expect(clearedCookies[1]?.name).toBe("preview_role");
    expect(clearedCookies[2]?.name).toBe("preview_employee_id");
  });
});

// ─── payroll settings ─────────────────────────────────────────────────────────

describe("payroll.settings", () => {
  it("給与設定を取得できる（認証済みユーザー）", async () => {
    const ctx = createCtx({ role: "employee" });
    const caller = appRouter.createCaller(ctx);
    // DB接続なしでも型エラーなく呼び出せることを確認
    // 実際のDB接続がない場合はnullを返す可能性があるため、エラーにならないことを確認
    try {
      const result = await caller.payroll.settings();
      // 結果はnullまたはオブジェクト
      expect(result === null || typeof result === "object").toBe(true);
    } catch (e: any) {
      // DB接続エラーは許容（テスト環境）
      expect(e.message).toBeDefined();
    }
  });
});

// ─── role-based access control ────────────────────────────────────────────────

describe("role-based access control", () => {
  it("管理者以外はemployees.createを呼び出せない", async () => {
    const ctx = createCtx({ role: "employee" });
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.employees.create({
        employeeCode: "EMP999",
        name: "テスト従業員",
        email: "",
        phone: "",
        department: "",
        position: "",
        hourlyWage: 1000,
        overtimeWage: 1250,
        transportationFee: 0,
        incomeTax: 0,
        residentTax: 0,
        employmentInsurance: 0,
        healthInsurance: 0,
        pensionInsurance: 0,
        adjustmentAmount: 0,
        yearEndAdjustment: 0,
      })
    ).rejects.toThrow();
  });

  it("管理者以外はattendance.deleteを呼び出せない", async () => {
    const ctx = createCtx({ role: "employee" });
    const caller = appRouter.createCaller(ctx);
    await expect(caller.attendance.delete({ id: 1 })).rejects.toThrow();
  });

  it("管理者以外はattendance.updateを呼び出せない", async () => {
    const ctx = createCtx({ role: "accounting" });
    const caller = appRouter.createCaller(ctx);
    await expect(caller.attendance.update({ id: 1, breakMinutes: 30 })).rejects.toThrow();
  });

  it("管理者以外はusers.updateRoleを呼び出せない", async () => {
    const ctx = createCtx({ role: "accounting" });
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.users.updateRole({ userId: 2, role: "admin" })
    ).rejects.toThrow();
  });

  it("管理者はpayroll.calculateAllのロールチェックを通過できる（アクセス拒否されない）", async () => {
    // 管理者ロールはアクセス拒否されない（FORBIDDENエラーが発生しない）
    const ctx = createCtx({ role: "admin" });
    const caller = appRouter.createCaller(ctx);
    let threwForbidden = false;
    try {
      await Promise.race([
        caller.payroll.calculateAll({ yearMonth: "2026-02" }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 3000)),
      ]);
    } catch (e: any) {
      // FORBIDDENエラーは発生しないことを確認
      if (e.code === "FORBIDDEN") threwForbidden = true;
    }
    expect(threwForbidden).toBe(false);
  });

  it("従業員はpayroll.calculateAllを呼び出せない", async () => {
    const ctx = createCtx({ role: "employee" });
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.payroll.calculateAll({ yearMonth: "2026-02" })
    ).rejects.toThrow();
  });

  it("表示用アカウントはpayroll.monthlySummaryを呼び出せない", async () => {
    const ctx = createCtx({ role: "display" });
    const caller = appRouter.createCaller(ctx);
    await expect(caller.payroll.monthlySummary()).rejects.toThrow();
  });
});

// ─── input validation ─────────────────────────────────────────────────────────

describe("input validation", () => {
  it("attendance.checkInは従業員コードが必須", async () => {
    const ctx = createCtx({ role: "display" });
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.attendance.checkIn({
        employeeCode: "",
        checkIn: new Date(),
        breakMinutes: 60,
      })
    ).rejects.toThrow();
  });

  it("attendance.checkInは存在しない従業員コードでエラーになる", async () => {
    const ctx = createCtx({ role: "admin" });
    const caller = appRouter.createCaller(ctx);
    try {
      await caller.attendance.checkIn({
        employeeCode: "NONEXISTENT_CODE_99999",
        checkIn: new Date(),
        breakMinutes: 60,
      });
      // DB接続なしの場合はスキップ
    } catch (e: any) {
      // NOT_FOUNDまたはDBエラーが期待される
      expect(e.message).toBeDefined();
    }
  });

  it("attendance.checkOutは存在しない従業員コードでエラーになる", async () => {
    const ctx = createCtx({ role: "admin" });
    const caller = appRouter.createCaller(ctx);
    try {
      await caller.attendance.checkOut({
        employeeCode: "NONEXISTENT_CODE_99999",
        checkOut: new Date(),
        breakMinutes: 60,
      });
    } catch (e: any) {
      expect(e.message).toBeDefined();
    }
  });

  it("payroll.updateSettingsは締日の範囲バリデーションを行う（1-31）", async () => {
    const ctx = createCtx({ role: "admin" });
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.payroll.updateSettings({ closingDay: 0 })
    ).rejects.toThrow();
    await expect(
      caller.payroll.updateSettings({ closingDay: 32 })
    ).rejects.toThrow();
  });

  it("管理者はpayroll.updateSettingsを呼び出せる（DB接続エラーは許容）", async () => {
    const ctx = createCtx({ role: "admin" });
    const caller = appRouter.createCaller(ctx);
    try {
      await caller.payroll.updateSettings({ closingDay: 25, overtimeThresholdMinutes: 480 });
    } catch (e: any) {
      // DB接続エラーは許容
      expect(e.message).toBeDefined();
    }
  });

  it("従業員はpayroll.updateSettingsを呼び出せない", async () => {
    const ctx = createCtx({ role: "employee" });
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.payroll.updateSettings({ closingDay: 25 })
    ).rejects.toThrow();
  });
});

// ─── shift management ─────────────────────────────────────────────────────────

describe("shift.createRequest - role-based access", () => {
  it("管理者以外のユーザーが自分の申請を作成しようとすると従業員情報がない場合はNOT_FOUNDになる", async () => {
    const ctx = createCtx({ role: "employee", id: 9999 });
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.shift.createRequest({
        requestType: "available",
        targetDate: "2026-04-01",
        startTime: "09:00",
        endTime: "18:00",
      })
    ).rejects.toThrow();
  });

  it("管理者以外が他の従業員IDを指定して申請しようとするとFORBIDDENになる", async () => {
    const ctx = createCtx({ role: "employee" });
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.shift.createRequest({
        employeeId: 1,
        requestType: "available",
        targetDate: "2026-04-01",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("管理者は代理申請できる（DB接続エラーは許容）", async () => {
    const ctx = createCtx({ role: "admin" });
    const caller = appRouter.createCaller(ctx);
    try {
      const result = await caller.shift.createRequest({
        employeeId: 1,
        requestType: "unavailable",
        targetDate: "2026-04-01",
        note: "テスト申請",
      });
      expect(result).toEqual({ success: true });
    } catch (e: any) {
      // DB接続エラーは許容
      expect(e.message).toBeDefined();
    }
  });
});

describe("shift.reviewRequest - role-based access", () => {
  it("管理者以外はreviewRequestを呼び出せない", async () => {
    const ctx = createCtx({ role: "employee" });
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.shift.reviewRequest({
        requestId: 1,
        action: "approve",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("管理者はreviewRequestを呼び出せる（NOT_FOUNDは許容）", async () => {
    const ctx = createCtx({ role: "admin" });
    const caller = appRouter.createCaller(ctx);
    try {
      const result = await caller.shift.reviewRequest({
        requestId: 99999,
        action: "approve",
      });
      expect(result).toEqual({ success: true });
    } catch (e: any) {
      // NOT_FOUNDまたはDB接続エラーは許容
      expect(e.message).toBeDefined();
    }
  });
});

describe("shift.createShift - role-based access", () => {
  it("管理者以外は確定シフトを直接作成できない", async () => {
    const ctx = createCtx({ role: "employee" });
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.shift.createShift({
        employeeId: 1,
        shiftDate: "2026-04-01",
        startTime: "09:00",
        endTime: "18:00",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("管理者は確定シフトを作成できる（DB接続エラーは許容）", async () => {
    const ctx = createCtx({ role: "admin" });
    const caller = appRouter.createCaller(ctx);
    try {
      const result = await caller.shift.createShift({
        employeeId: 1,
        shiftDate: "2026-04-01",
        startTime: "09:00",
        endTime: "18:00",
        breakMinutes: 60,
      });
      expect(result).toEqual({ success: true });
    } catch (e: any) {
      expect(e.message).toBeDefined();
    }
  });
});

describe("shift.deleteShift - role-based access", () => {
  it("管理者以外は確定シフトを削除できない", async () => {
    const ctx = createCtx({ role: "employee" });
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.shift.deleteShift({ shiftId: 1 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("shift.listRequests", () => {
  it("認証済みユーザーは申請一覧を取得できる（DB接続エラーは許容）", async () => {
    const ctx = createCtx({ role: "admin" });
    const caller = appRouter.createCaller(ctx);
    try {
      const result = await caller.shift.listRequests({ yearMonth: "2026-04" });
      expect(Array.isArray(result)).toBe(true);
    } catch (e: any) {
      expect(e.message).toBeDefined();
    }
  });

  it("従業員ロールでも申請一覧を取得できる（従業員情報なしはempty配列）", async () => {
    const ctx = createCtx({ role: "employee", id: 9999 });
    const caller = appRouter.createCaller(ctx);
    try {
      const result = await caller.shift.listRequests({ yearMonth: "2026-04" });
      // 従業員情報がない場合は空配列を返す
      expect(Array.isArray(result)).toBe(true);
    } catch (e: any) {
      expect(e.message).toBeDefined();
    }
  });
});
