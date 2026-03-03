import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";

const PREVIEW_ROLE_LABELS: Record<string, string> = {
  employee: "従業員",
  accounting: "経理",
  display: "表示用",
};

/**
 * プレビュー中に画面最上部に固定表示されるバナー
 * 管理者のみ表示される
 */
export default function PreviewBannerFixed() {
  const { user, refresh } = useAuth();
  const utils = trpc.useUtils();

  const setPreviewRole = trpc.auth.setPreviewRole.useMutation({
    onSuccess: async () => {
      await utils.auth.me.invalidate();
      await utils.invalidate();
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });

  const isPreview = (user as any)?.isPreviewMode === true;
  const currentPreviewRole = (user as any)?.previewRole as string | null;
  const currentPreviewEmployeeId = (user as any)?.previewEmployeeId as number | null;

  const employeesQuery = trpc.employees.list.useQuery(undefined, {
    enabled: isPreview && currentPreviewRole === "employee",
  });

  if (!isPreview) return null;

  const handleClear = () => {
    setPreviewRole.mutate({ role: null, employeeId: null });
    toast.success("プレビューを終了しました");
  };

  const empName = (() => {
    if (currentPreviewRole !== "employee" || currentPreviewEmployeeId == null) return null;
    const emp = (employeesQuery.data ?? []).find((e: any) => e.id === currentPreviewEmployeeId);
    return emp ? emp.name : null;
  })();

  return (
    <div className="fixed top-0 left-0 right-0 z-[100] bg-amber-500 text-white text-xs font-medium flex items-center justify-between px-3 py-1.5 shadow-md">
      <div className="flex items-center gap-1.5">
        <Eye className="w-3.5 h-3.5 flex-shrink-0" />
        <span>
          プレビュー中：{PREVIEW_ROLE_LABELS[currentPreviewRole ?? ""] ?? currentPreviewRole}
          {empName ? `（${empName}）` : ""}
        </span>
      </div>
      <button
        onClick={handleClear}
        disabled={setPreviewRole.isPending}
        className="flex items-center gap-1 bg-white/20 hover:bg-white/30 rounded px-2 py-0.5 transition-colors disabled:opacity-50"
      >
        <EyeOff className="w-3 h-3" />
        <span>終了</span>
      </button>
    </div>
  );
}
