import { trpc } from "@/lib/trpc";
import { getYearMonthOptionsWithClosingDay, getDefaultYearMonth } from "@/lib/utils";
import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { Calculator, RefreshCw } from "lucide-react";

function formatYen(n: number | string | null | undefined) {
  return `¥${Number(n ?? 0).toLocaleString()}`;
}

function formatMinutes(m: number | null | undefined) {
  if (m == null) return "-";
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${h}時間${String(min).padStart(2, "0")}分`;
}

/** 過去N ヶ月分の年月オプションを生成（新しい順） */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function getYearMonthOptions(count = 24) {
  const options: { value: string; label: string }[] = [];
  const now = new Date();
  for (let i = 0; i < count; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = `${d.getFullYear()}年${d.getMonth() + 1}月`;
    options.push({ value: ym, label });
  }
  return options;
}

export default function MonthlySummaryPage() {
  const now = new Date();
  const currentYM = getDefaultYearMonth(25);

  // デフォルト：過去12ヶ月（13ヶ月前の月 〜 当月）
  const defaultFrom = useMemo(() => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }, []);

  const [fromYM, setFromYM] = useState(defaultFrom);
  const [toYM, setToYM] = useState(currentYM);
  const [calcYM, setCalcYM] = useState(currentYM);
  const [selectedYM, setSelectedYM] = useState<string | null>(null);
  const [showDetail, setShowDetail] = useState(false);

  const payrollSettings = trpc.payroll.settings.useQuery();
  const closingDay = payrollSettings.data?.closingDay ?? 25;
  const ymOptions = useMemo(() => getYearMonthOptionsWithClosingDay(closingDay, 24), [closingDay]);

  const summary = trpc.payroll.monthlySummary.useQuery({ fromYM, toYM });
  const detailRecords = trpc.payroll.list.useQuery(
    { yearMonth: selectedYM ?? "" },
    { enabled: !!selectedYM }
  );
  const utils = trpc.useUtils();

  const calculateAll = trpc.payroll.calculateAll.useMutation({
    onSuccess: (data) => {
      toast.success(`${data.count}名分の給与を計算しました（${calcYM}）`);
      utils.payroll.monthlySummary.invalidate();
      utils.payroll.list.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  // 期間内の全月を一括計算
  const handleBulkCalculate = async () => {
    const months: string[] = [];
    const [fy, fm] = fromYM.split("-").map(Number);
    const [ty, tm] = toYM.split("-").map(Number);
    let y = fy, m = fm;
    while (y < ty || (y === ty && m <= tm)) {
      months.push(`${y}-${String(m).padStart(2, "0")}`);
      m++;
      if (m > 12) { m = 1; y++; }
    }
    for (const ym of months) {
      await calculateAll.mutateAsync({ yearMonth: ym });
    }
  };

  const chartData = useMemo(() => {
    return (summary.data ?? []).map((d) => ({
      yearMonth: d.yearMonth.replace(/^(\d{4})-(\d{2})$/, "$1/$2"),
      total: Number(d.totalNetWage ?? 0),
      rawYM: d.yearMonth,
    }));
  }, [summary.data]);

  const handleBarClick = (data: any) => {
    if (data && data.activePayload?.[0]) {
      const ym = data.activePayload[0].payload.rawYM;
      setSelectedYM(ym);
      setShowDetail(true);
    }
  };

  const detailEmployees = (detailRecords.data ?? []).map((r) => ({
    ...r.record,
    employeeName: r.employee?.name ?? "不明",
  }));

  return (
    <div className="px-4 py-4 space-y-4">
      {/* 期間フィルター */}
      <div className="bg-card rounded-xl border border-border p-3 space-y-3">
        <p className="text-xs font-semibold text-muted-foreground">表示期間</p>
        <div className="flex gap-2 items-center">
          <Select value={fromYM} onValueChange={setFromYM}>
            <SelectTrigger className="flex-1 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ymOptions.map((o) => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-muted-foreground text-sm shrink-0">〜</span>
          <Select value={toYM} onValueChange={setToYM}>
            <SelectTrigger className="flex-1 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ymOptions.map((o) => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 px-2"
            onClick={() => { setFromYM(defaultFrom); setToYM(currentYM); }}
            title="過去12ヶ月にリセット"
          >
            <RefreshCw className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* 給与計算実行 */}
      <div className="bg-card rounded-xl border border-border p-3 space-y-2">
        <p className="text-xs font-semibold text-muted-foreground">給与計算実行</p>
        <div className="flex gap-2">
          <Select value={calcYM} onValueChange={setCalcYM}>
            <SelectTrigger className="flex-1 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ymOptions.map((o) => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            onClick={() => calculateAll.mutate({ yearMonth: calcYM })}
            disabled={calculateAll.isPending}
            className="shrink-0"
          >
            <Calculator className="w-4 h-4 mr-1" />
            {calculateAll.isPending ? "計算中..." : "計算"}
          </Button>
        </div>
        <Button
          variant="secondary"
          size="sm"
          className="w-full text-xs"
          onClick={handleBulkCalculate}
          disabled={calculateAll.isPending}
        >
          {calculateAll.isPending ? "計算中..." : `表示期間（${fromYM} 〜 ${toYM}）を一括再計算`}
        </Button>
      </div>

      {/* 月別給与総額グラフ */}
      <div className="bg-card rounded-xl border border-border p-4">
        <h2 className="text-sm font-bold text-foreground mb-1">月別給与総額（差引支給額合計）</h2>
        <p className="text-xs text-muted-foreground mb-3">
          {fromYM.replace("-", "年")}月 〜 {toYM.replace("-", "年")}月
        </p>
        {summary.isLoading ? (
          <div className="text-center py-8 text-muted-foreground text-sm">読み込み中...</div>
        ) : chartData.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground text-sm">
            データがありません。給与計算を実行してください。
          </div>
        ) : (
          <div className="w-full">
            <ResponsiveContainer width="100%" height={Math.max(200, chartData.length * 36)}>
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 0, right: 64, left: 52, bottom: 0 }}
                onClick={handleBarClick}
                style={{ cursor: "pointer" }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v) => `${(v / 10000).toFixed(0)}万`}
                  tick={{ fontSize: 10 }}
                />
                <YAxis
                  type="category"
                  dataKey="yearMonth"
                  tick={{ fontSize: 10 }}
                  width={48}
                />
                <Tooltip
                  formatter={(v: number) => [`¥${v.toLocaleString()}`, "差引支給額合計"]}
                  labelStyle={{ fontSize: 12 }}
                  contentStyle={{ fontSize: 12, borderRadius: 8 }}
                />
                <Bar dataKey="total" radius={[0, 4, 4, 0]}>
                  {chartData.map((entry, index) => (
                    <Cell
                      key={index}
                      fill={entry.rawYM === selectedYM ? "#1d4ed8" : "#3b82f6"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="text-xs text-center text-muted-foreground mt-2">
              棒グラフをタップすると従業員別詳細を表示
            </p>
          </div>
        )}
      </div>

      {/* 従業員別詳細ダイアログ */}
      <Dialog open={showDetail} onOpenChange={setShowDetail}>
        <DialogContent className="max-w-sm mx-4 max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {selectedYM?.replace("-", "年")}月 - 従業員別給与
            </DialogTitle>
          </DialogHeader>
          {detailRecords.isLoading ? (
            <div className="text-center py-4 text-muted-foreground text-sm">読み込み中...</div>
          ) : detailEmployees.length === 0 ? (
            <div className="text-center py-4 text-muted-foreground text-sm">データがありません</div>
          ) : (
            <div className="space-y-3">
              {detailEmployees.map((r) => (
                <div key={r.id} className="bg-muted/50 rounded-xl p-3 space-y-2">
                  <p className="font-bold text-foreground text-sm">{r.employeeName}</p>
                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">出勤日数</span>
                      <span className="font-medium">{r.workDays}日</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">勤務時間</span>
                      <span className="font-medium">{formatMinutes(r.normalWorkMinutes)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">通常給与</span>
                      <span className="font-medium">{formatYen(r.normalWage)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">残業給与</span>
                      <span className="font-medium">{formatYen(r.overtimeWage)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">控除合計</span>
                      <span className="font-medium text-red-600">-{formatYen(r.totalDeduction)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground font-semibold">差引支給額</span>
                      <span className="font-bold text-primary">{formatYen(r.netWage)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
