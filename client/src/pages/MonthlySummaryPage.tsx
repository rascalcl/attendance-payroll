import { trpc } from "@/lib/trpc";
import { useState } from "react";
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
import { Calculator, ChevronRight } from "lucide-react";

function formatYen(n: number | string | null | undefined) {
  return `¥${Number(n ?? 0).toLocaleString()}`;
}

function formatMinutes(m: number | null | undefined) {
  if (m == null) return "-";
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${h}時間${String(min).padStart(2, "0")}分`;
}

function getYearMonthOptions() {
  const options = [];
  const now = new Date();
  for (let i = 0; i < 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = `${d.getFullYear()}年${d.getMonth() + 1}月`;
    options.push({ value: ym, label });
  }
  return options;
}

export default function MonthlySummaryPage() {
  const [selectedYM, setSelectedYM] = useState<string | null>(null);
  const [showDetail, setShowDetail] = useState(false);

  const summary = trpc.payroll.monthlySummary.useQuery();
  const employees = trpc.employees.list.useQuery();
  const detailRecords = trpc.payroll.list.useQuery(
    { yearMonth: selectedYM ?? "" },
    { enabled: !!selectedYM }
  );
  const utils = trpc.useUtils();

  const now = new Date();
  const defaultYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const calculateAll = trpc.payroll.calculateAll.useMutation({
    onSuccess: (data) => {
      toast.success(`${data.count}名分の給与を計算しました`);
      utils.payroll.monthlySummary.invalidate();
      utils.payroll.list.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const chartData = (summary.data ?? []).map((d) => ({
    yearMonth: d.yearMonth.replace("-", "年") + "月",
    total: Number(d.totalNetWage ?? 0),
    rawYM: d.yearMonth,
  }));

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
      {/* 計算ボタン */}
      <div className="flex gap-2">
        <Select
          value={defaultYM}
          onValueChange={() => {}}
        >
          <SelectTrigger className="flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {getYearMonthOptions().map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          onClick={() => calculateAll.mutate({ yearMonth: defaultYM })}
          disabled={calculateAll.isPending}
          className="shrink-0"
        >
          <Calculator className="w-4 h-4 mr-1" />
          {calculateAll.isPending ? "計算中..." : "再計算"}
        </Button>
      </div>

      {/* 月別給与総額グラフ */}
      <div className="bg-card rounded-xl border border-border p-4">
        <h2 className="text-sm font-bold text-foreground mb-3">月別給与総額（差引支給額合計）</h2>
        {summary.isLoading ? (
          <div className="text-center py-8 text-muted-foreground text-sm">読み込み中...</div>
        ) : chartData.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground text-sm">
            データがありません。「再計算」ボタンで給与を計算してください。
          </div>
        ) : (
          <div className="w-full">
            <ResponsiveContainer width="100%" height={Math.max(200, chartData.length * 36)}>
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 0, right: 60, left: 60, bottom: 0 }}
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
                  width={56}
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
