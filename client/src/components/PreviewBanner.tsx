import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Eye, EyeOff, ChevronDown } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const PREVIEW_ROLE_LABELS: Record<string, string> = {
  employee: "従業員",
  accounting: "経理",
  display: "表示用",
};

export default function PreviewBanner() {
  const { user, refresh } = useAuth();
  const [open, setOpen] = useState(false);
  const utils = trpc.useUtils();

  const employeesQuery = trpc.employees.list.useQuery(undefined, {
    enabled: (user as any)?.actualRole === "admin",
  });

  const setPreviewRole = trpc.auth.setPreviewRole.useMutation({
    onSuccess: async () => {
      await utils.auth.me.invalidate();
      await utils.invalidate();
      refresh();
      setOpen(false);
    },
    onError: (e) => toast.error(e.message),
  });

  // 管理者以外は何も表示しない
  if ((user as any)?.actualRole !== "admin") return null;

  const isPreview = (user as any)?.isPreviewMode === true;
  const currentPreviewRole = (user as any)?.previewRole as string | null;
  const currentPreviewEmployeeId = (user as any)?.previewEmployeeId as number | null;

  const handleClear = () => {
    setPreviewRole.mutate({ role: null, employeeId: null });
    toast.success("プレビューを終了しました");
  };

  const handleSetRole = (role: "employee" | "accounting" | "display", employeeId?: number) => {
    setPreviewRole.mutate({ role, employeeId: employeeId ?? null });
    toast.success(`${PREVIEW_ROLE_LABELS[role]}としてプレビュー中`);
  };

  const employees = employeesQuery.data ?? [];

  return (
    <>
      {/* プレビュー中バナー */}
      {isPreview && (
        <div className="fixed top-0 left-0 right-0 z-50 bg-amber-500 text-white text-xs font-medium flex items-center justify-between px-3 py-1.5 shadow-md">
          <div className="flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5 flex-shrink-0" />
            <span>
              プレビュー中：{PREVIEW_ROLE_LABELS[currentPreviewRole ?? ""] ?? currentPreviewRole}
              {currentPreviewEmployeeId != null && employees.length > 0 && (() => {
                const emp = employees.find((e: any) => e.id === currentPreviewEmployeeId);
                return emp ? `（${emp.name}）` : "";
              })()}
            </span>
          </div>
          <button
            onClick={handleClear}
            className="flex items-center gap-1 bg-white/20 hover:bg-white/30 rounded px-2 py-0.5 transition-colors"
          >
            <EyeOff className="w-3 h-3" />
            <span>終了</span>
          </button>
        </div>
      )}

      {/* ロール切り替えドロップダウン（PageHeaderに組み込む形で表示） */}
      <div className="relative">
        <button
          onClick={() => setOpen((v) => !v)}
          className={cn(
            "flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium transition-colors",
            isPreview
              ? "bg-amber-100 text-amber-700 hover:bg-amber-200"
              : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          )}
          title="ロールをプレビュー"
        >
          <Eye className="w-3 h-3" />
          <span>{isPreview ? `${PREVIEW_ROLE_LABELS[currentPreviewRole ?? ""]}プレビュー` : "ロール切替"}</span>
          <ChevronDown className={cn("w-3 h-3 transition-transform", open && "rotate-180")} />
        </button>

        {open && (
          <>
            {/* オーバーレイ */}
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
            <div className="absolute right-0 top-full mt-1 z-50 bg-white border border-border rounded-lg shadow-lg min-w-[200px] overflow-hidden">
              <div className="px-3 py-2 text-xs text-muted-foreground border-b border-border font-medium">
                ロールプレビュー
              </div>

              {/* プレビュー解除 */}
              {isPreview && (
                <button
                  onClick={handleClear}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-muted flex items-center gap-2 text-foreground"
                >
                  <EyeOff className="w-3.5 h-3.5 text-muted-foreground" />
                  プレビューを終了（管理者に戻る）
                </button>
              )}

              {/* 経理・表示用ロール */}
              {(["accounting", "display"] as const).map((role) => (
                <button
                  key={role}
                  onClick={() => handleSetRole(role)}
                  className={cn(
                    "w-full text-left px-3 py-2 text-xs hover:bg-muted flex items-center gap-2",
                    currentPreviewRole === role && !currentPreviewEmployeeId ? "bg-amber-50 text-amber-700" : "text-foreground"
                  )}
                >
                  <Eye className="w-3.5 h-3.5 text-muted-foreground" />
                  {PREVIEW_ROLE_LABELS[role]}としてプレビュー
                </button>
              ))}

              {/* 従業員ロール（従業員選択付き） */}
              {employees.length > 0 && (
                <>
                  <div className="px-3 py-1.5 text-[10px] text-muted-foreground border-t border-border mt-1">
                    従業員としてプレビュー
                  </div>
                  <div className="max-h-40 overflow-y-auto">
                    {employees.map((emp: any) => (
                      <button
                        key={emp.id}
                        onClick={() => handleSetRole("employee", emp.id)}
                        className={cn(
                          "w-full text-left px-3 py-2 text-xs hover:bg-muted flex items-center gap-2",
                          currentPreviewRole === "employee" && currentPreviewEmployeeId === emp.id
                            ? "bg-amber-50 text-amber-700"
                            : "text-foreground"
                        )}
                      >
                        <Eye className="w-3.5 h-3.5 text-muted-foreground" />
                        {emp.name}
                        {emp.employeeCode && (
                          <span className="text-muted-foreground ml-auto">{emp.employeeCode}</span>
                        )}
                      </button>
                    ))}
                  </div>
                </>
              )}

              {employees.length === 0 && (
                <button
                  onClick={() => handleSetRole("employee")}
                  className={cn(
                    "w-full text-left px-3 py-2 text-xs hover:bg-muted flex items-center gap-2",
                    currentPreviewRole === "employee" ? "bg-amber-50 text-amber-700" : "text-foreground"
                  )}
                >
                  <Eye className="w-3.5 h-3.5 text-muted-foreground" />
                  従業員としてプレビュー
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}
