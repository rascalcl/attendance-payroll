import { trpc } from "@/lib/trpc";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Settings, Clock, Calendar } from "lucide-react";

export default function SettingsPage() {
  const settings = trpc.payroll.settings.useQuery();
  const utils = trpc.useUtils();

  const [closingDay, setClosingDay] = useState<number>(25);
  const [overtimeHours, setOvertimeHours] = useState<number>(8);

  useEffect(() => {
    if (settings.data) {
      setClosingDay(settings.data.closingDay);
      setOvertimeHours(Math.round(settings.data.overtimeThresholdMinutes / 60));
    }
  }, [settings.data]);

  const updateSettings = trpc.payroll.updateSettings.useMutation({
    onSuccess: () => {
      toast.success("設定を保存しました");
      utils.payroll.settings.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const handleSave = () => {
    if (closingDay < 1 || closingDay > 31) {
      toast.error("締日は1〜31の間で設定してください");
      return;
    }
    if (overtimeHours < 1 || overtimeHours > 24) {
      toast.error("残業判定時間は1〜24時間の間で設定してください");
      return;
    }
    updateSettings.mutate({
      closingDay,
      overtimeThresholdMinutes: overtimeHours * 60,
    });
  };

  if (settings.isLoading) {
    return (
      <div className="px-4 py-6 text-center text-muted-foreground text-sm">
        読み込み中...
      </div>
    );
  }

  return (
    <div className="px-4 py-6 space-y-6">
      <div className="flex items-center gap-2 mb-2">
        <Settings className="w-5 h-5 text-primary" />
        <h1 className="text-lg font-bold text-foreground">給与・勤務設定</h1>
      </div>

      {/* 締日設定 */}
      <div className="bg-card rounded-xl border border-border p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold text-foreground">締日設定</h2>
        </div>
        <div className="space-y-2">
          <Label htmlFor="closingDay">締日（毎月何日締め）</Label>
          <div className="flex items-center gap-2">
            <Input
              id="closingDay"
              type="number"
              min={1}
              max={31}
              value={closingDay}
              onChange={(e) => setClosingDay(Number(e.target.value))}
              className="w-24"
            />
            <span className="text-sm text-muted-foreground">日締め</span>
          </div>
          <p className="text-xs text-muted-foreground">
            例：25に設定すると、前月26日〜当月25日が1ヶ月の集計期間になります。
          </p>
        </div>
      </div>

      {/* 残業判定設定 */}
      <div className="bg-card rounded-xl border border-border p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold text-foreground">残業判定設定</h2>
        </div>
        <div className="space-y-2">
          <Label htmlFor="overtimeHours">1日の所定労働時間（残業判定の基準）</Label>
          <div className="flex items-center gap-2">
            <Input
              id="overtimeHours"
              type="number"
              min={1}
              max={24}
              value={overtimeHours}
              onChange={(e) => setOvertimeHours(Number(e.target.value))}
              className="w-24"
            />
            <span className="text-sm text-muted-foreground">時間</span>
          </div>
          <p className="text-xs text-muted-foreground">
            この時間を超えた分が残業時間として計算されます。デフォルトは8時間です。
          </p>
        </div>
      </div>

      {/* 現在の設定表示 */}
      {settings.data && (
        <div className="bg-muted/50 rounded-xl p-4 space-y-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">現在の設定</p>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div>
              <span className="text-muted-foreground">締日：</span>
              <span className="font-medium text-foreground">毎月{settings.data.closingDay}日</span>
            </div>
            <div>
              <span className="text-muted-foreground">所定労働：</span>
              <span className="font-medium text-foreground">
                {Math.floor(settings.data.overtimeThresholdMinutes / 60)}時間/日
              </span>
            </div>
          </div>
        </div>
      )}

      <Button
        className="w-full"
        onClick={handleSave}
        disabled={updateSettings.isPending}
      >
        {updateSettings.isPending ? "保存中..." : "設定を保存"}
      </Button>
    </div>
  );
}
