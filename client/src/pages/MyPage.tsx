import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useState, useMemo } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { User, Clock, FileText, Download, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";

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

function formatDateTime(d: Date | null | undefined) {
  if (!d) return "-";
  return new Date(d).toLocaleString("ja-JP", {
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

  const addRow = (label: string, value: string, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(10);
    doc.text(label, margin, y);
    doc.text(value, pageWidth - margin, y, { align: "right" });
    y += 6;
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
  addRow("Transportation", formatYen(record.transportationFee));
  addRow("Adjustment", formatYen(record.adjustmentAmount));
  y += 1;
  addRow("Gross Pay", formatYen(record.grossWage), true);

  y += 2;
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  addSection("Deductions");
  addRow("Resident Tax", formatYen(record.residentTax));
  addRow("Withholding Tax", formatYen(record.withholdingTax));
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

// ─── メインコンポーネント ─────────────────────────────────────────────────────

export default function MyPage() {
  const { user } = useAuth();

  const now = new Date();
  const defaultYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [yearMonth, setYearMonth] = useState(defaultYM);
  const [showAllRecords, setShowAllRecords] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const ymOptions = getYearMonthOptions();

  // 自分の従業員情報
  const myEmployee = trpc.employees.getMyEmployee.useQuery();

  // 自分の打刻記録
  const myRecords = trpc.attendance.list.useQuery({ yearMonth });

  // 自分の給与明細
  const myPayslip = trpc.payroll.getMyPayslip.useQuery({ yearMonth });

  const displayRecord = myPayslip.data?.record ?? null;
  const displayEmployee = myPayslip.data?.employee ?? myEmployee.data ?? null;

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
            {/* 勤怠サマリー */}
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

            {/* 支給 */}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">支給</p>
              {[
                { label: "通常賃金", value: displayRecord.normalWage },
                { label: "残業手当", value: displayRecord.overtimeWage },
                { label: "交通費", value: displayRecord.transportationFee },
                { label: "調整額", value: displayRecord.adjustmentAmount },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="text-foreground">{formatYen(value)}</span>
                </div>
              ))}
              <div className="flex justify-between text-sm font-semibold pt-1 border-t border-border">
                <span className="text-foreground">支給合計</span>
                <span className="text-foreground">{formatYen(displayRecord.grossWage)}</span>
              </div>
            </div>

            <Separator />

            {/* 控除 */}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">控除</p>
              {[
                { label: "住民税", value: displayRecord.residentTax },
                { label: "源泉徴収税", value: displayRecord.withholdingTax },
                { label: "雇用保険", value: displayRecord.employmentInsurance },
                { label: "健康保険", value: displayRecord.healthInsurance },
                { label: "厚生年金", value: displayRecord.pensionInsurance },
                { label: "所得税", value: displayRecord.incomeTax },
                { label: "年末調整", value: displayRecord.yearEndAdjustment },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="text-foreground">-{formatYen(value)}</span>
                </div>
              ))}
              <div className="flex justify-between text-sm font-semibold pt-1 border-t border-border">
                <span className="text-foreground">控除合計</span>
                <span className="text-destructive">-{formatYen(displayRecord.totalDeduction)}</span>
              </div>
            </div>

            <Separator />

            {/* 差引支給額 */}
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
