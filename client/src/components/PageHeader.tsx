import { useAuth } from "@/_core/hooks/useAuth";
import { useLocation } from "wouter";

const PAGE_TITLES: Record<string, string> = {
  "/": "出退勤選択",
  "/attendance": "出退勤選択",
  "/records": "出退勤記録",
  "/employees": "社員一覧",
  "/summary": "月別給与総額",
  "/payslip": "給与明細",
};

export default function PageHeader() {
  const [location] = useLocation();
  const { user } = useAuth();
  const title = PAGE_TITLES[location] ?? "出退勤管理システム";

  const roleLabel: Record<string, string> = {
    admin: "管理者",
    accounting: "経理",
    display: "表示用",
    employee: "従業員",
    user: "従業員",
  };

  return (
    <div className="page-header">
      <div className="flex items-center justify-between w-full">
        <h1 className="text-base font-bold text-foreground">{title}</h1>
        {user && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">{user.name}</span>
            <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full font-medium">
              {roleLabel[user.role ?? "user"] ?? "従業員"}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
