import { trpc } from "@/lib/trpc";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Settings, Clock, Calendar, Lightbulb, CheckCircle2, Circle, Clock3 } from "lucide-react";

// ─── 機能提案データ ───────────────────────────────────────────────────────────

type ProposalStatus = "pending" | "planned" | "done" | "wont_do";

interface Proposal {
  id: string;
  category: string;
  title: string;
  description: string;
  defaultStatus: ProposalStatus;
}

const PROPOSALS: Proposal[] = [
  {
    id: "打刻忘れ通知",
    category: "通知",
    title: "打刻忘れ通知",
    description: "出勤記録があるが一定時間（例：24時間）退勤打刻がない場合に管理者へ通知を送る機能。",
    defaultStatus: "pending",
  },
  {
    id: "CSV出力",
    category: "エクスポート",
    title: "月次レポートのCSV出力",
    description: "月別の出退勤記録を従業員別にCSV形式でダウンロードできる機能。",
    defaultStatus: "pending",
  },
  {
    id: "休日設定",
    category: "勤務ルール",
    title: "法定休日・所定休日の設定",
    description: "法定休日（日曜等）と所定休日（会社指定）を設定し、休日出勤手当の自動計算に利用する機能。",
    defaultStatus: "pending",
  },
  {
    id: "給与設定UI",
    category: "給与",
    title: "給与設定UI（市県民税・源泉徴収・雇用保険）",
    description: "時給・各種控除（市県民税・源泉徴収・雇用保険）の設定画面を従業員ごとに管理できる機能。",
    defaultStatus: "pending",
  },
  {
    id: "打刻バイブ",
    category: "UX",
    title: "打刻時の音・バイブレーション",
    description: "スキャン成功時にビープ音や端末バイブレーションを追加し、読み取り完了をより明確にフィードバックする機能。",
    defaultStatus: "pending",
  },
  {
    id: "マルチテナント",
    category: "SaaS",
    title: "マルチテナント対応",
    description: "複数の事業所・企業がそれぞれ独立したデータを持てるSaaS型マルチテナント構成への対応。",
    defaultStatus: "pending",
  },
];

const STATUS_CONFIG: Record<ProposalStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending:  { label: "未着手", color: "bg-muted text-muted-foreground", icon: <Circle className="w-3.5 h-3.5" /> },
  planned:  { label: "実装予定", color: "bg-blue-100 text-blue-700", icon: <Clock3 className="w-3.5 h-3.5" /> },
  done:     { label: "実装済み", color: "bg-green-100 text-green-700", icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  wont_do:  { label: "対象外", color: "bg-orange-100 text-orange-700", icon: <Circle className="w-3.5 h-3.5 opacity-40" /> },
};

const STORAGE_KEY = "proposal_statuses";

function loadStatuses(): Record<string, ProposalStatus> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
  } catch {
    return {};
  }
}

function saveStatuses(statuses: Record<string, ProposalStatus>) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(statuses));
}

function ProposalBoard() {
  const [statuses, setStatuses] = useState<Record<string, ProposalStatus>>(loadStatuses);

  const cycleStatus = (id: string) => {
    const order: ProposalStatus[] = ["pending", "planned", "done", "wont_do"];
    const current = statuses[id] ?? "pending";
    const next = order[(order.indexOf(current) + 1) % order.length];
    const updated = { ...statuses, [id]: next };
    setStatuses(updated);
    saveStatuses(updated);
  };

  const grouped = PROPOSALS.reduce<Record<string, Proposal[]>>((acc, p) => {
    (acc[p.category] ??= []).push(p);
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground bg-muted rounded-lg p-3">
        今後の機能追加候補の一覧です。ステータスをタップして変更できます（ローカル保存）。
      </p>
      {Object.entries(grouped).map(([category, proposals]) => (
        <div key={category} className="space-y-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide px-1">{category}</p>
          {proposals.map((p) => {
            const status = statuses[p.id] ?? p.defaultStatus;
            const cfg = STATUS_CONFIG[status];
            return (
              <div key={p.id} className="bg-card rounded-xl border border-border p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-foreground leading-snug">{p.title}</p>
                  <button
                    onClick={() => cycleStatus(p.id)}
                    className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${cfg.color}`}
                  >
                    {cfg.icon}
                    {cfg.label}
                  </button>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">{p.description}</p>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// ─── メインコンポーネント ─────────────────────────────────────────────────────

export default function SettingsPage() {
  const settings = trpc.payroll.settings.useQuery();
  const utils = trpc.useUtils();

  const [closingDay, setClosingDay] = useState<number | null>(null);
  const [overtimeHours, setOvertimeHours] = useState<number | null>(null);
  const [autoCalcHour, setAutoCalcHour] = useState<number | null>(null);
  const [prefecture, setPrefecture] = useState<string | null>(null);

  useEffect(() => {
    if (settings.data) {
      // サーバーデータが取得できてから初めてstateを設定する（デフォルト値での上書きを防止）
      setClosingDay(settings.data.closingDay);
      setOvertimeHours(Math.round(settings.data.overtimeThresholdMinutes / 60));
      setAutoCalcHour((settings.data as any).autoCalcHour ?? 19);
      setPrefecture((settings.data as any).prefecture ?? "熊本");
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
    if (closingDay === null || overtimeHours === null || autoCalcHour === null || prefecture === null) {
      toast.error("設定を読み込んでから保存してください");
      return;
    }
    if (closingDay < 1 || closingDay > 31) {
      toast.error("締日は1～31の間で設定してください");
      return;
    }
    if (overtimeHours < 1 || overtimeHours > 24) {
      toast.error("残業判定時間は1～24時間の間で設定してください");
      return;
    }
    if (autoCalcHour < 0 || autoCalcHour > 23) {
      toast.error("自動再計算時刻は0～23時の間で設定してください");
      return;
    }
    updateSettings.mutate({
      closingDay,
      overtimeThresholdMinutes: overtimeHours * 60,
      autoCalcHour,
      prefecture,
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
    <div className="px-4 py-6 space-y-4">
      <div className="flex items-center gap-2 mb-2">
        <Settings className="w-5 h-5 text-primary" />
        <h1 className="text-lg font-bold text-foreground">設定</h1>
      </div>

      <Tabs defaultValue="payroll">
        <TabsList className="w-full">
          <TabsTrigger value="payroll" className="flex-1">
            <Calendar className="w-3.5 h-3.5 mr-1.5" />給与・勤務
          </TabsTrigger>
          <TabsTrigger value="proposals" className="flex-1">
            <Lightbulb className="w-3.5 h-3.5 mr-1.5" />機能提案
          </TabsTrigger>
        </TabsList>

        {/* ─── 給与・勤務設定タブ ─────────────────────────────────── */}
        <TabsContent value="payroll" className="space-y-4 mt-4">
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
                  value={closingDay ?? ""}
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

          {/* 都道府県設定 */}
          <div className="bg-card rounded-xl border border-border p-4 space-y-4">
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold text-foreground">社会保険の都道府県設定</h2>
            </div>
            <div className="space-y-2">
              <Label htmlFor="prefecture">都道府県（協会けんぽの健康保険料率に使用）</Label>
              <select
                id="prefecture"
                value={prefecture ?? "熊本"}
                onChange={(e) => setPrefecture(e.target.value)}
                className="w-full border border-input bg-background rounded-md px-3 py-2 text-sm"
              >
                {["北海道","青森","岩手","宮城","秋田","山形","福島","茨城","栃木","群馬","埼玉","千葉","東京","神奈川","新潟","富山","石川","福井","山梨","長野","岐阜","静岡","愛知","三重","滋賀","京都","大阪","兵庫","奈良","和歌山","鳥取","島根","岡山","広島","山口","徳島","香川","愛媛","高知","福岡","佐賀","長崎","熊本","大分","宮崎","鹿児島","沖縄"].map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                協会けんぽの健康保険料率は都道府県によって異なります。正しい都道府県を選択してください。
              </p>
            </div>
          </div>

          {/* 自動再計算設定 */}
          <div className="bg-card rounded-xl border border-border p-4 space-y-4">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold text-foreground">自動再計算設定</h2>
            </div>
            <div className="space-y-2">
              <Label htmlFor="autoCalcHour">自動再計算の実行時刻（日本時間）</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="autoCalcHour"
                  type="number"
                  min={0}
                  max={23}
                  value={autoCalcHour ?? ""}
                  onChange={(e) => setAutoCalcHour(Number(e.target.value))}
                  className="w-24"
                />
                <span className="text-sm text-muted-foreground">時</span>
              </div>
              <p className="text-xs text-muted-foreground">
                毎日この時刻に最新月の給与を自動再計算します。デフォルトは19時（19:00）です。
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
                  value={overtimeHours ?? ""}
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
                <div>
                  <span className="text-muted-foreground">自動再計算：</span>
                  <span className="font-medium text-foreground">
                    毎日{(settings.data as any).autoCalcHour ?? 19}時
                  </span>
                </div>
              </div>
            </div>
          )}

          <Button
            className="w-full"
            onClick={handleSave}
            disabled={updateSettings.isPending || settings.isLoading || closingDay === null || overtimeHours === null || autoCalcHour === null}
          >
            {settings.isLoading ? "読み込み中..." : updateSettings.isPending ? "保存中..." : "設定を保存"}
          </Button>
        </TabsContent>

        {/* ─── 機能提案タブ ─────────────────────────────────────────── */}
        <TabsContent value="proposals" className="mt-4">
          <ProposalBoard />
        </TabsContent>
      </Tabs>
    </div>
  );
}
