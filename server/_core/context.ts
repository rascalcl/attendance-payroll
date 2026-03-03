import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import { sdk } from "./sdk";
import { parse as parseCookieHeader } from "cookie";

export const PREVIEW_ROLE_COOKIE = "preview_role";
export const PREVIEW_EMPLOYEE_COOKIE = "preview_employee_id";

export type PreviewRole = "employee" | "accounting" | "display" | null;

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
  /** 管理者がプレビュー中のロール（null = プレビューなし） */
  previewRole: PreviewRole;
  /** プレビュー対象の従業員ID（null = 自分自身） */
  previewEmployeeId: number | null;
  /** 実際のロール（previewRoleを考慮した有効ロール） */
  effectiveRole: User["role"] | null;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: User | null = null;

  try {
    user = await sdk.authenticateRequest(opts.req);
  } catch (error) {
    // Authentication is optional for public procedures.
    user = null;
  }

  // プレビューロールの読み取り（管理者のみ有効）
  let previewRole: PreviewRole = null;
  let previewEmployeeId: number | null = null;

  if (user?.role === "admin") {
    const cookies = parseCookieHeader(opts.req.headers.cookie ?? "");
    const rawPreviewRole = cookies[PREVIEW_ROLE_COOKIE];
    const rawPreviewEmployeeId = cookies[PREVIEW_EMPLOYEE_COOKIE];

    if (rawPreviewRole && ["employee", "accounting", "display"].includes(rawPreviewRole)) {
      previewRole = rawPreviewRole as PreviewRole;
    }
    if (rawPreviewEmployeeId && !isNaN(Number(rawPreviewEmployeeId))) {
      previewEmployeeId = Number(rawPreviewEmployeeId);
    }
  }

  const effectiveRole = previewRole ?? user?.role ?? null;

  return {
    req: opts.req,
    res: opts.res,
    user,
    previewRole,
    previewEmployeeId,
    effectiveRole,
  };
}
