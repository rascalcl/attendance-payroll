import { useAuth } from "@/_core/hooks/useAuth";
import { AlarmClock, BarChart3, CalendarDays, FileText, List, Settings, Users, UserCircle, Wallet } from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";

interface NavItem {
  path: string;
  label: string;
  icon: React.ReactNode;
  roles: string[];
}

const NAV_ITEMS: NavItem[] = [
  {
    path: "/attendance",
    label: "出退勤選択",
    icon: <AlarmClock className="w-5 h-5" />,
    roles: ["admin", "accounting", "display", "employee", "user"],
  },
  {
    path: "/records",
    label: "出退勤記録",
    icon: <List className="w-5 h-5" />,
    roles: ["admin", "accounting", "employee", "user"],
  },
  {
    path: "/shift",
    label: "シフト",
    icon: <CalendarDays className="w-5 h-5" />,
    roles: ["admin", "accounting", "employee", "user"],
  },
  {
    path: "/employees",
    label: "社員一覧",
    icon: <Users className="w-5 h-5" />,
    roles: ["admin", "accounting"],
  },
  {
    path: "/summary",
    label: "月別給与総額",
    icon: <BarChart3 className="w-5 h-5" />,
    roles: ["admin", "accounting"],
  },
  {
    path: "/mypage",
    label: "マイページ",
    icon: <UserCircle className="w-5 h-5" />,
    roles: ["employee", "user"],
  },
  {
    path: "/payslip",
    label: "給与明細",
    icon: <FileText className="w-5 h-5" />,
    roles: ["admin", "accounting"],
  },
  {
    path: "/wage-settings",
    label: "給与設定",
    icon: <Wallet className="w-5 h-5" />,
    roles: ["admin", "accounting"],
  },
  {
    path: "/settings",
    label: "設定",
    icon: <Settings className="w-5 h-5" />,
    roles: ["admin"],
  },
];

export default function BottomNav() {
  const [location, navigate] = useLocation();
  const { user } = useAuth();
  const role = user?.role ?? "user";

  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(role));

  return (
    <div className="bottom-nav">
      <div className="flex items-stretch">
        {visibleItems.map((item) => {
          const isActive = location === item.path || (location === "/" && item.path === "/attendance");
          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className={cn(
                "flex flex-col items-center justify-center gap-1 flex-1 py-2 text-xs transition-colors",
                isActive
                  ? "text-primary border-t-2 border-primary"
                  : "text-muted-foreground border-t-2 border-transparent"
              )}
            >
              {item.icon}
              <span className="text-[10px] leading-tight text-center">{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
