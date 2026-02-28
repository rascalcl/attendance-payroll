import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useState, useEffect, useRef, useMemo } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import {
  User, Clock, FileText, Download, ChevronDown, ChevronUp,
  QrCode, CheckCircle2, LogIn, LogOut, AlertCircle, BarChart3,
} from "lucide-react";
import { cn } from "@/lib/utils";
import QRCode from "qrcode";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
} from "recharts";

// ─── ユーティリティ ───────────────────────────────────────────────────────────

function formatYen(n: number | string | null | undefined) {
  return `¥${Number(n ?? 0).toLocaleString()}`;
}

function formatMinutes(m: number | null | undefined) {
  if (m == null) return "-";
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${h}時間${String(min).padStart(2, "0")}分`;
}

function formatTime(d: Date | null | undefined) {
  if (!d) return "-";
  return new Date(d).toLocaleTimeString("ja-JP", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit" });
}

function formatDateTime(d: Date | null | undefined) {
  if (!d) return "-";
  return new Date(d).toLocaleString("ja-JP", {
    timeZone: "Asia/Tokyo",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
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

async function generatePayslipPdf(record: any, employee: any, yearMonth: string) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 20;
  let y = 20;

  doc.setFontSize(18);
  doc.setFont("helvetica", "bold");
  doc.text("PAYSLIP", pageWidth / 2, y, { align: "center" });
  y += 8;

  doc.setFontSize(12);
  doc.setFont("helvetica", "normal");
  const ymLabel = yearMonth.replace("-", "/");
  doc.text(`${ymLabel} - ${employee?.name ?? "Employee"}`, pageWidth / 2, y, { align: "center" });
  y += 12;

  doc.setLineWidth(0.5);
  doc.line(margin, y, pageWidth - margin, y);
  y += 8;

  const addRow = (label: string, value: string, bold = false, note?: string) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(10);
    doc.text(label, margin, y);
    doc.text(value, pageWidth - margin, y, { align: "right" });
    y += 5;
    if (note) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(130, 130, 130);
      doc.text(`  ${note}`, margin + 2, y);
      doc.setTextColor(0, 0, 0);
      y += 4.5;
    } else {
      y += 1;
    }
  };

  const addSection = (title: string) => {
    y += 2;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(100, 100, 100);
    doc.text(title.toUpperCase(), margin, y);
    doc.setTextColor(0, 0, 0);
    y += 5;
  };

  addSection("Attendance");
  addRow("Work Days", `${record.workDays ?? 0} days`);
  addRow("Regular Hours", formatMinutes(record.normalWorkMinutes));
  addRow("Overtime Hours", formatMinutes(record.overtimeMinutes));

  y += 2;
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  addSection("Earnings");
  addRow("Hourly Wage", formatYen(record.hourlyWage));
  addRow("Regular Pay", formatYen(record.normalWage));
  addRow("Overtime Pay", formatYen(record.overtimeWage));
  addRow("Transportation", formatYen(record.transportationFee), false, record.transportationNote ?? undefined);
  addRow("Adjustment", formatYen(record.adjustmentAmount), false, record.adjustmentNote ?? undefined);
  y += 1;
  addRow("Gross Pay", formatYen(record.grossWage), true);

  y += 2;
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  addSection("Deductions");
  addRow("Resident Tax", formatYen(record.residentTax));
  addRow("Withholding Tax", formatYen(record.withholdingTax), false, record.withholdingNote ?? undefined);
  addRow("Employment Insurance", formatYen(record.employmentInsurance));
  addRow("Health Insurance", formatYen(record.healthInsurance));
  addRow("Pension Insurance", formatYen(record.pensionInsurance));
  addRow("Income Tax", formatYen(record.incomeTax));
  addRow("Year-end Adj.", formatYen(record.yearEndAdjustment));
  y += 1;
  addRow("Total Deductions", `-${formatYen(record.totalDeduction)}`, true);

  y += 4;
  doc.line(margin, y, pageWidth - margin, y);
  y += 8;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("NET PAY", margin, y);
  doc.text(formatYen(record.netWage), pageWidth - margin, y, { align: "right" });

  y = doc.internal.pageSize.getHeight() - 15;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(150, 150, 150);
  doc.text(`Generated: ${new Date().toLocaleDateString("ja-JP")}`, pageWidth / 2, y, { align: "center" });

  doc.save(`payslip_${employee?.name ?? "employee"}_${yearMonth}.pdf`);
}

// ─── QRコードコンポーネント ───────────────────────────────────────────────────

function MyQRCode({ employeeCode, name }: { employeeCode: string; name: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [showQR, setShowQR] = useState(false);

  useEffect(() => {
    if (showQR && canvasRef.current) {
      QRCode.toCanvas(canvasRef.current, employeeCode, {
        width: 240,
        margin: 2,
        color: { dark: "#000000", light: "#ffffff" },
      }).catch(console.error);
    }
  }, [showQR, employeeCode]);

  return (
    <div className="bg-card rounded-xl border border-border overflow-hidden">
      <button
        className="w-full flex items-center gap-2 px-4 py-3 text-left"
        onClick={() => setShowQR(!showQR)}
      >
        <QrCode className="w-4 h-4 text-primary" />
        <h2 className="text-sm font-semibold text-foreground flex-1">マイQRコード</h2>
        <span className="text-xs text-muted-foreground">{showQR ? "閉じる" : "表示する"}</span>
        {showQR ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {showQR && (
        <div className="border-t border-border px-4 py-5 flex flex-col items-center gap-3">
          <canvas ref={canvasRef} className="rounded-lg shadow-sm" />
          <div className="text-center space-y-0.5">
            <p className="font-semibold text-foreground text-sm">{name}</p>
            <p className="text-xs text-muted-foreground">社員コード: {employeeCode}</p>
          </div>
          <p className="text-xs text-muted-foreground text-center bg-muted rounded-lg px-3 py-2">
            このQRコードを打刻端末にかざして使用します。スクリーンショットで保存することもできます。
          </p>
        </div>
      )}
    </div>
  );
}

// ─── 本日の打刻状況コンポーネント ─────────────────────────────────────────────

function TodayStatus() {
  const todayStatus = trpc.attendance.myTodayStatus.useQuery(undefined, {
    refetchInterval: 30000,
  });

  const status = todayStatus.data?.status ?? "absent";
  const checkIn = todayStatus.data?.checkIn;
  const checkOut = todayStatus.data?.checkOut;

  const today = new Date().toLocaleDateString("ja-JP", {
    year: "numeric", month: "long", day: "numeric", weekday: "short",
  });

  const statusConfig = {
    absent: {
      label: "本日未出勤",
      color: "bg-muted text-muted-foreground",
      icon: <AlertCircle className="w-5 h-5" />,
      borderColor: "border-border",
    },
    working: {
      label: "出勤中",
      color: "bg-green-50 text-green-700",
      icon: <LogIn className="w-5 h-5 text-green-600" />,
      borderColor: "border-green-200",
    },
    done: {
      label: "退勤済み",
      color: "bg-blue-50 text-blue-700",
      icon: <CheckCircle2 className="w-5 h-5 text-blue-600" />,
      borderColor: "border-blue-200",
    },
  };

  const cfg = statusConfig[status];

  return (
    <div className={cn("bg-card rounded-xl border p-4 space-y-3", cfg.borderColor)}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-semibold text-foreground">本日の打刻状況</h2>
        </div>
        <span className="text-xs text-muted-foreground">{today}</span>
      </div>

      <div className={cn("flex items-center gap-3 rounded-lg px-3 py-2.5", cfg.color)}>
        {cfg.icon}
        <span className="font-semibold text-sm">{cfg.label}</span>
      </div>

      {(checkIn || checkOut) && (
        <div className="grid grid-cols-2 gap-2 text-sm">
          {checkIn && (
            <div className="flex items-center gap-2 bg-muted/50 rounded-lg px-3 py-2">
              <LogIn className="w-3.5 h-3.5 text-green-600 shrink-0" />
              <div>
                <p className="text-xs text-muted-foreground">出勤</p>
                <p className="font-semibold text-foreground">{formatTime(checkIn)}</p>
              </div>
            </div>
          )}
          {checkOut && (
            <div className="flex items-center gap-2 bg-muted/50 rounded-lg px-3 py-2">
              <LogOut className="w-3.5 h-3.5 text-orange-600 shrink-0" />
              <div>
                <p className="text-xs text-muted-foreground">退勤</p>
                <p className="font-semibold text-foreground">{formatTime(checkOut)}</p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── 月次集計グラフコンポーネント ─────────────────────────────────────────────

function MonthlyChart({ records }: { records: any[] }) {
  const chartData = useMemo(() => {
    if (!records.length) return [];
    return records
      .filter((r: any) => r.workMinutes != null && r.checkIn)
      .map((r: any) => ({
        day: new Date(r.checkIn).getDate() + "日",
        通常: Math.min(r.workMinutes ?? 0, 480),
        残業: Math.max(0, (r.workMinutes ?? 0) - 480),
      }))
      .sort((a, b) => parseInt(a.day) - parseInt(b.day));
  }, [records]);

  const totalWork = records.reduce((s: number, r: any) => s + (r.workMinutes ?? 0), 0);
  const totalOvertime = records.reduce((s: number, r: any) => s + Math.max(0, (r.workMinutes ?? 0) - 480), 0);
  const workDays = records.filter((r: any) => r.workMinutes != null && r.workMinutes > 0).length;

  if (!chartData.length) return null;

  return (
    <div className="bg-card rounded-xl border border-border overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
        <BarChart3 className="w-4 h-4 text-primary" />
        <h2 className="text-sm font-semibold text-foreground">月次集計</h2>
      </div>
      <div className="p-4 space-y-4">
        {/* サマリー */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="bg-muted/50 rounded-lg p-2">
            <p className="text-xs text-muted-foreground">出勤日数</p>
            <p className="text-xl font-bold text-foreground">{workDays}</p>
            <p className="text-xs text-muted-foreground">日</p>
          </div>
          <div className="bg-muted/50 rounded-lg p-2">
            <p className="text-xs text-muted-foreground">総労働時間</p>
            <p className="text-base font-bold text-foreground leading-tight mt-0.5">
              {Math.floor(totalWork / 60)}h{totalWork % 60}m
            </p>
          </div>
          <div className="bg-orange-50 rounded-lg p-2">
            <p className="text-xs text-orange-600">残業時間</p>
            <p className="text-base font-bold text-orange-600 leading-tight mt-0.5">
              {Math.floor(totalOvertime / 60)}h{totalOvertime % 60}m
            </p>
          </div>
        </div>

        {/* バーチャート */}
        <div className="h-36">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }} barSize={8}>
              <XAxis dataKey="day" tick={{ fontSize: 9 }} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 9 }} tickFormatter={(v) => `${Math.floor(v / 60)}h`} />
              <Tooltip
                formatter={(value: number, name: string) => [
                  `${Math.floor(value / 60)}h${value % 60}m`,
                  name,
                ]}
                labelStyle={{ fontSize: 11 }}
                contentStyle={{ fontSize: 11 }}
              />
              <Bar dataKey="通常" stackId="a" fill="#3b82f6" radius={[0, 0, 2, 2]} />
              <Bar dataKey="残業" stackId="a" fill="#f97316" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="flex items-center gap-4 justify-center text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><span className="w-3 h-2 rounded bg-blue-500 inline-block" />通常時間</span>
          <span className="flex items-center gap-1"><span className="w-3 h-2 rounded bg-orange-500 inline-block" />残業時間</span>
        </div>
      </div>
    </div>
  );
}

// ─── メインコンポーネント ─────────────────────────────────────────────────────

export default function MyPage() {
  const { user } = useAuth();

  const now = new Date();
  const defaultYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [yearMonth, setYearMonth] = useState(defaultYM);
  const [showAllRecords, setShowAllRecords] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const ymOptions = getYearMonthOptions();

  const myEmployee = trpc.employees.getMyEmployee.useQuery();
  const myRecords = trpc.attendance.list.useQuery({ yearMonth });
  const myPayslip = trpc.payroll.getMyPayslip.useQuery({ yearMonth });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const displayRecord = (myPayslip.data?.record ?? null) as any;
  const displayEmployee = (myPayslip.data?.employee ?? myEmployee.data) ?? null;

  const records = myRecords.data ?? [];
  const visibleRecords = showAllRecords ? records : records.slice(0, 5);

  const handleDownloadPdf = async () => {
    if (!displayRecord || !displayEmployee) return;
    setIsGeneratingPdf(true);
    try {
      await generatePayslipPdf(displayRecord, displayEmployee, yearMonth);
      toast.success("PDFをダウンロードしました");
    } catch (err) {
      console.error("PDF generation error:", err);
      toast.error("PDF生成に失敗しました");
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // 従業員紐付けなし
  if (!myEmployee.isLoading && !myEmployee.data) {
    return (
      <div className="px-4 py-8 flex flex-col items-center gap-4 text-center">
        <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center">
          <User className="w-8 h-8 text-muted-foreground" />
        </div>
        <div className="space-y-1">
          <p className="font-semibold text-foreground">従業員情報が紐付けられていません</p>
          <p className="text-sm text-muted-foreground">
            管理者に連絡して、あなたのアカウントと従業員情報を紐付けてもらってください。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 py-4 space-y-4">
      {/* プロフィールカード */}
      <div className="bg-card rounded-xl border border-border p-4 flex items-center gap-3">
        <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center shrink-0">
          <span className="text-lg font-bold text-primary">
            {(myEmployee.data?.name ?? user?.name ?? "?")[0]}
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-bold text-foreground truncate">
            {myEmployee.data?.name ?? user?.name ?? "読み込み中..."}
          </p>
          <p className="text-xs text-muted-foreground truncate">
            {[myEmployee.data?.department, myEmployee.data?.position].filter(Boolean).join(" / ") || "部署・役職未設定"}
          </p>
          <p className="text-xs text-muted-foreground">
            社員コード: {myEmployee.data?.employeeCode ?? "-"}
          </p>
        </div>
      </div>

      {/* 本日の打刻状況 */}
      <TodayStatus />

      {/* マイQRコード */}
      {myEmployee.data && (
        <MyQRCode
          employeeCode={myEmployee.data.employeeCode}
          name={myEmployee.data.name}
        />
      )}

      {/* 月選択 */}
      <Select value={yearMonth} onValueChange={setYearMonth}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ymOptions.map((o) => (
            <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* 月次集計グラフ */}
      {records.length > 0 && <MonthlyChart records={records} />}

      {/* 打刻記録 */}
      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
          <Clock className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-semibold text-foreground">打刻記録</h2>
          <span className="ml-auto text-xs text-muted-foreground">{records.length}件</span>
        </div>

        {myRecords.isLoading ? (
          <div className="text-center py-6 text-muted-foreground text-sm">読み込み中...</div>
        ) : records.length === 0 ? (
          <div className="text-center py-6 text-muted-foreground text-sm">この月の打刻記録はありません</div>
        ) : (
          <div>
            {visibleRecords.map((r: any) => (
              <div key={r.id} className="px-4 py-3 border-b border-border last:border-0">
                <div className="flex items-center justify-between text-xs">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-green-600">出勤</span>
                      <span className="text-foreground">{formatDateTime(r.checkIn)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-orange-600">退勤</span>
                      <span className={cn("text-foreground", !r.checkOut && "text-muted-foreground")}>
                        {r.checkOut ? formatDateTime(r.checkOut) : "未退勤"}
                      </span>
                    </div>
                  </div>
                  <div className="text-right space-y-0.5">
                    <p className="font-medium text-foreground">{formatMinutes(r.workMinutes)}</p>
                    {r.breakMinutes != null && (
                      <p className="text-muted-foreground">休憩{r.breakMinutes}分</p>
                    )}
                  </div>
                </div>
                {r.note && (
                  <p className="text-xs text-muted-foreground mt-1 italic">{r.note}</p>
                )}
              </div>
            ))}
            {records.length > 5 && (
              <button
                className="w-full py-2.5 text-xs text-primary flex items-center justify-center gap-1 hover:bg-muted/50 transition-colors"
                onClick={() => setShowAllRecords(!showAllRecords)}
              >
                {showAllRecords ? (
                  <><ChevronUp className="w-3.5 h-3.5" />閉じる</>
                ) : (
                  <><ChevronDown className="w-3.5 h-3.5" />残り{records.length - 5}件を表示</>
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {/* 給与明細 */}
      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
          <FileText className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-semibold text-foreground">給与明細</h2>
        </div>

        {myPayslip.isLoading ? (
          <div className="text-center py-6 text-muted-foreground text-sm">読み込み中...</div>
        ) : !displayRecord ? (
          <div className="text-center py-6 text-muted-foreground text-sm">
            この月の給与明細はまだ作成されていません
          </div>
        ) : (
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-muted/50 rounded-lg p-2">
                <p className="text-xs text-muted-foreground">出勤日数</p>
                <p className="text-lg font-bold text-foreground">{displayRecord.workDays ?? 0}</p>
                <p className="text-xs text-muted-foreground">日</p>
              </div>
              <div className="bg-muted/50 rounded-lg p-2">
                <p className="text-xs text-muted-foreground">通常時間</p>
                <p className="text-base font-bold text-foreground leading-tight mt-0.5">
                  {formatMinutes(displayRecord.normalWorkMinutes)}
                </p>
              </div>
              <div className="bg-muted/50 rounded-lg p-2">
                <p className="text-xs text-muted-foreground">残業時間</p>
                <p className="text-base font-bold text-orange-600 leading-tight mt-0.5">
                  {formatMinutes(displayRecord.overtimeMinutes)}
                </p>
              </div>
            </div>

            <Separator />

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">支給</p>
              {[
                { label: "通常賃金", value: displayRecord.normalWage, note: null },
                { label: "残業手当", value: displayRecord.overtimeWage, note: null },
                { label: "交通費", value: displayRecord.transportationFee, note: displayRecord.transportationNote },
                { label: "調整額", value: displayRecord.adjustmentAmount, note: displayRecord.adjustmentNote },
              ].map(({ label, value, note }) => (
                <div key={label} className="space-y-0.5">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="text-foreground">{formatYen(value)}</span>
                  </div>
                  {note && <p className="text-xs text-muted-foreground/70 pl-1">{note}</p>}
                </div>
              ))}
              <div className="flex justify-between text-sm font-semibold pt-1 border-t border-border">
                <span className="text-foreground">支給合計</span>
                <span className="text-foreground">{formatYen(displayRecord.grossWage)}</span>
              </div>
            </div>

            <Separator />

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">控除</p>
              {[
                { label: "住民税", value: displayRecord.residentTax, note: null },
                { label: "源泉彴収税", value: displayRecord.withholdingTax, note: displayRecord.withholdingNote },
                { label: "雇用保険", value: displayRecord.employmentInsurance, note: null },
                { label: "健康保険", value: displayRecord.healthInsurance, note: null },
                { label: "厚生年金", value: displayRecord.pensionInsurance, note: null },
                { label: "所得税", value: displayRecord.incomeTax, note: null },
                { label: "年末調整", value: displayRecord.yearEndAdjustment, note: null },
              ].map(({ label, value, note }) => (
                <div key={label} className="space-y-0.5">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="text-foreground">-{formatYen(value)}</span>
                  </div>
                  {note && <p className="text-xs text-muted-foreground/70 pl-1">{note}</p>}
                </div>
              ))}
              <div className="flex justify-between text-sm font-semibold pt-1 border-t border-border">
                <span className="text-foreground">控除合計</span>
                <span className="text-destructive">-{formatYen(displayRecord.totalDeduction)}</span>
              </div>
            </div>

            <Separator />

            <div className="flex justify-between items-center bg-primary/5 rounded-lg px-3 py-3">
              <span className="font-bold text-foreground">差引支給額</span>
              <span className="text-xl font-bold text-primary">{formatYen(displayRecord.netWage)}</span>
            </div>

            <Button
              className="w-full"
              variant="outline"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
            >
              <Download className="w-4 h-4 mr-2" />
              {isGeneratingPdf ? "生成中..." : "PDFでダウンロード"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
