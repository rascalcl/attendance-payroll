import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { getLoginUrl } from "@/const";
import { AlarmClock, BarChart3, FileText, QrCode, Users } from "lucide-react";
import { useEffect } from "react";
import { useLocation } from "wouter";

export default function Home() {
  const { isAuthenticated, loading } = useAuth();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!loading && isAuthenticated) {
      navigate("/attendance");
    }
  }, [isAuthenticated, loading, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground text-sm">読み込み中...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-primary/5 to-background flex flex-col">
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12">
        {/* ロゴ・タイトル */}
        <div className="text-center mb-10">
          <div className="w-20 h-20 bg-primary rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg">
            <AlarmClock className="w-10 h-10 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-2">出退勤管理システム</h1>
          <p className="text-muted-foreground text-sm">勤怠管理・給与計算を一元管理</p>
        </div>

        {/* 機能紹介 */}
        <div className="w-full max-w-sm space-y-3 mb-10">
          {[
            { icon: <QrCode className="w-5 h-5 text-primary" />, text: "QRコードで簡単打刻" },
            { icon: <Users className="w-5 h-5 text-primary" />, text: "社員情報の一元管理" },
            { icon: <BarChart3 className="w-5 h-5 text-primary" />, text: "月別給与総額グラフ" },
            { icon: <FileText className="w-5 h-5 text-primary" />, text: "給与明細をデジタルで確認" },
          ].map((item, i) => (
            <div key={i} className="flex items-center gap-3 bg-card rounded-xl p-3 shadow-sm border border-border">
              <div className="w-9 h-9 bg-primary/10 rounded-lg flex items-center justify-center shrink-0">
                {item.icon}
              </div>
              <span className="text-sm font-medium text-foreground">{item.text}</span>
            </div>
          ))}
        </div>

        {/* ログインボタン */}
        <div className="w-full max-w-sm">
          <Button
            className="w-full h-12 text-base font-semibold rounded-xl shadow-md"
            onClick={() => (window.location.href = getLoginUrl())}
          >
            ログインして開始
          </Button>
          <p className="text-center text-xs text-muted-foreground mt-3">
            Manus アカウントでログインします
          </p>
        </div>
      </div>
    </div>
  );
}
