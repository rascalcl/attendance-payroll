import { useAuth } from "@/_core/hooks/useAuth";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import PreviewBanner from "./PreviewBanner";

const PAGE_TITLES: Record<string, string> = {
  "/": "出退勤選択",
  "/attendance": "出退勤選択",
  "/records": "出退勤記録",
  "/employees": "社員一覧",
  "/summary": "月別給与総額",
  "/payslip": "給与明細",
};

const ROLE_LABELS: Record<string, string> = {
  admin: "管理者",
  accounting: "経理",
  display: "表示用",
  employee: "従業員",
  user: "従業員",
};

const ROLE_COLORS: Record<string, string> = {
  admin: "bg-red-100 text-red-700",
  accounting: "bg-purple-100 text-purple-700",
  display: "bg-green-100 text-green-700",
  employee: "bg-blue-100 text-blue-700",
  user: "bg-blue-100 text-blue-700",
};

export default function PageHeader() {
  const [location, navigate] = useLocation();
  const { user } = useAuth();
  const title = PAGE_TITLES[location] ?? "出退勤管理システム";
  const role = user?.role ?? "user";
  const logoutMutation = trpc.auth.logout.useMutation({
    onSuccess: () => {
      toast.success("ログアウトしました");
      navigate("/");
      window.location.reload();
    },
  });

  return (
    <div className="page-header">
      <div className="flex items-center justify-between w-full">
        <h1 className="text-base font-bold text-foreground">{title}</h1>
        {user && (
          <div className="flex items-center gap-2">
            {/* 管理者のみロール切り替えボタンを表示 */}
            {(user as any)?.actualRole === "admin" && (
              <PreviewBanner />
            )}
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground hidden sm:block">{user.name}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ROLE_COLORS[role] ?? "bg-gray-100 text-gray-700"}`}>
                {ROLE_LABELS[role] ?? role}
              </span>
            </div>
            <button
              onClick={() => logoutMutation.mutate()}
              className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
              title="ログアウト"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
