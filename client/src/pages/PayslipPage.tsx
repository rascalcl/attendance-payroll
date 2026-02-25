import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { Download } from "lucide-react";

function formatYen(n: number | string | null | undefined) {
  return `¥${Number(n ?? 0).toLocaleString()}`;
}

function formatMinutes(m: number | null | undefined) {
  if (m == null) return "-";
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${h}:${String(min).padStart(2, "0")}`;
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

  // フォント設定（日本語対応のためBase64埋め込みは省略し、英語で出力）
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 20;
  let y = 20;

  // タイトル
  doc.setFontSize(18);
  doc.setFont("helvetica", "bold");
  doc.text("PAYSLIP", pageWidth / 2, y, { align: "center" });
  y += 8;

  doc.setFontSize(12);
  doc.setFont("helvetica", "normal");
  const ymLabel = yearMonth.replace("-", "/");
  doc.text(`${ymLabel} - ${employee?.name ?? "Employee"}`, pageWidth / 2, y, { align: "center" });
  y += 12;

  // 区切り線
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

  // 勤怠情報
  addSection("Attendance");
  addRow("Work Days", `${record.workDays ?? 0} days`);
  addRow("Regular Hours", formatMinutes(record.normalWorkMinutes));
  addRow("Overtime Hours", formatMinutes(record.overtimeMinutes));

  y += 2;
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  // 支給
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

  // 控除
  addSection("Deductions");
  addRow("Resident Tax", formatYen(record.residentTax));
  addRow("Withholding Tax", formatYen(record.withholdingTax));
  addRow("Employment Insurance", formatYen(record.employmentInsurance));
  addRow("Health Insurance", formatYen(record.healthInsurance));
  addRow("Pension Insurance", formatYen(record.pensionInsurance));
  addRow("Income Tax", formatYen(record.incomeTax));
  addRow("Refund", formatYen(record.refund));
  addRow("Year-end Adj.", formatYen(record.yearEndAdjustment));
  y += 1;
  addRow("Total Deductions", `-${formatYen(record.totalDeduction)}`, true);

  y += 4;
  doc.line(margin, y, pageWidth - margin, y);
  y += 8;

  // 差引支給額
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("NET PAY", margin, y);
  doc.text(formatYen(record.netWage), pageWidth - margin, y, { align: "right" });

  // フッター
  y = doc.internal.pageSize.getHeight() - 15;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(150, 150, 150);
  doc.text(`Generated: ${new Date().toLocaleDateString("ja-JP")}`, pageWidth / 2, y, { align: "center" });

  const filename = `payslip_${employee?.name ?? "employee"}_${yearMonth}.pdf`;
  doc.save(filename);
}

export default function PayslipPage() {
  const { user } = useAuth();
  const isAdminOrAccounting = user?.role === "admin" || user?.role === "accounting";
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const now = new Date();
  const defaultYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [yearMonth, setYearMonth] = useState(defaultYM);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | undefined>();

  const employees = trpc.employees.list.useQuery(undefined, { enabled: isAdminOrAccounting });

  // 管理者・経理：選択した従業員の給与明細
  // 従業員：自分の給与明細
  const adminPayslip = trpc.payroll.list.useQuery(
    { employeeId: selectedEmployeeId, yearMonth },
    { enabled: isAdminOrAccounting && !!selectedEmployeeId }
  );

  const myPayslip = trpc.payroll.getMyPayslip.useQuery(
    { yearMonth },
    { enabled: !isAdminOrAccounting }
  );

  const ymOptions = getYearMonthOptions();

  // 表示するデータを決定
  let displayRecord: any = null;
  let displayEmployee: any = null;

  if (isAdminOrAccounting) {
    if (adminPayslip.data && adminPayslip.data.length > 0) {
      displayRecord = adminPayslip.data[0].record;
      displayEmployee = adminPayslip.data[0].employee;
    }
  } else {
    if (myPayslip.data) {
      displayRecord = myPayslip.data.record;
      displayEmployee = myPayslip.data.employee;
    }
  }

  const isLoading = isAdminOrAccounting ? adminPayslip.isLoading : myPayslip.isLoading;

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

  return (
    <div className="px-4 py-4 space-y-4">
      {/* フィルター */}
      <div className="flex gap-2">
        <Select value={yearMonth} onValueChange={setYearMonth}>
          <SelectTrigger className="flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ymOptions.map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {isAdminOrAccounting && (
          <Select
            value={selectedEmployeeId ? String(selectedEmployeeId) : ""}
            onValueChange={(v) => setSelectedEmployeeId(v ? Number(v) : undefined)}
          >
            <SelectTrigger className="flex-1">
              <SelectValue placeholder="従業員を選択" />
            </SelectTrigger>
            <SelectContent>
              {employees.data?.map((e) => (
                <SelectItem key={e.id} value={String(e.id)}>{e.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* 給与明細 */}
      {isAdminOrAccounting && !selectedEmployeeId ? (
        <div className="text-center py-12 text-muted-foreground text-sm">
          従業員を選択してください
        </div>
      ) : isLoading ? (
        <div className="text-center py-8 text-muted-foreground text-sm">読み込み中...</div>
      ) : !displayRecord ? (
        <div className="text-center py-12 text-muted-foreground text-sm">
          <p>給与データがありません</p>
          <p className="text-xs mt-1">管理者に給与計算を依頼してください</p>
        </div>
      ) : (
        <div className="bg-card rounded-xl border border-border overflow-hidden">
          {/* ヘッダー */}
          <div className="bg-primary px-4 py-5 text-center text-white">
            <h2 className="text-xl font-bold">{displayEmployee?.name ?? "従業員"}</h2>
            <p className="text-sm opacity-90 mt-0.5">
              {yearMonth.replace("-", "年")}月 給与明細
            </p>
          </div>

          <div className="p-4 space-y-4">
            {/* 勤怠情報 */}
            <div>
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wide mb-2">勤怠情報</h3>
              <div className="space-y-2">
                {[
                  { label: "出勤日数", value: `${displayRecord.workDays ?? 0}日` },
                  { label: "通常勤務時間（h）", value: formatMinutes(displayRecord.normalWorkMinutes) },
                  { label: "残業勤務時間 切捨", value: formatMinutes(displayRecord.overtimeMinutes) },
                ].map(({ label, value }) => (
                  <div key={label} className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">{label}</span>
                    <span className="text-sm font-medium text-foreground">{value}</span>
                  </div>
                ))}
              </div>
            </div>

            <Separator />

            {/* 支給項目 */}
            <div>
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wide mb-2">支給</h3>
              <div className="space-y-2">
                {[
                  { label: "時給", value: formatYen(displayRecord.hourlyWage), note: null },
                  { label: "通常勤務給与額", value: formatYen(displayRecord.normalWage), note: null },
                  { label: "残業給与額", value: formatYen(displayRecord.overtimeWage), note: null },
                  { label: "交通費計", value: formatYen(displayRecord.transportationFee), note: displayRecord.transportationNote },
                  { label: "調整金", value: formatYen(displayRecord.adjustmentAmount), note: displayRecord.adjustmentNote },
                ].map(({ label, value, note }) => (
                  <div key={label} className="flex justify-between items-start">
                    <div>
                      <span className="text-sm text-muted-foreground">{label}</span>
                      {note && <p className="text-xs text-muted-foreground/70 mt-0.5">{note}</p>}
                    </div>
                    <span className="text-sm font-medium text-foreground ml-2 shrink-0">{value}</span>
                  </div>
                ))}
                <div className="flex justify-between items-center pt-1 border-t border-border">
                  <span className="text-sm font-semibold text-foreground">給与額合計</span>
                  <span className="text-sm font-bold text-foreground">{formatYen(displayRecord.grossWage)}</span>
                </div>
              </div>
            </div>

            <Separator />

            {/* 控除項目 */}
            <div>
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wide mb-2">控除</h3>
              <div className="space-y-2">
                {[
                  { label: "市県民税", value: formatYen(displayRecord.residentTax), note: null },
                  { label: "源況徴収税額", value: formatYen(displayRecord.withholdingTax), note: displayRecord.withholdingNote },
                  { label: "雇用保険金額", value: formatYen(displayRecord.employmentInsurance), note: null },
                  { label: "健康保険", value: formatYen(displayRecord.healthInsurance), note: null },
                  { label: "厉生年金", value: formatYen(displayRecord.pensionInsurance), note: null },
                  { label: "所得税", value: formatYen(displayRecord.incomeTax), note: null },
                  { label: "還付金", value: formatYen(displayRecord.refund), note: null },
                  { label: "年末調整額", value: formatYen(displayRecord.yearEndAdjustment), note: null },
                ].map(({ label, value, note }) => (
                  <div key={label} className="flex justify-between items-start">
                    <div>
                      <span className="text-sm text-muted-foreground">{label}</span>
                      {note && <p className="text-xs text-muted-foreground/70 mt-0.5">{note}</p>}
                    </div>
                    <span className="text-sm font-medium text-foreground ml-2 shrink-0">{value}</span>
                  </div>
                ))}
                <div className="flex justify-between items-center pt-1 border-t border-border">
                  <span className="text-sm font-semibold text-foreground">小計（控除合計）</span>
                  <span className="text-sm font-bold text-red-600">-{formatYen(displayRecord.totalDeduction)}</span>
                </div>
              </div>
            </div>

            <Separator />

            {/* 差引支給額 */}
            <div className="bg-primary/5 rounded-xl p-4">
              <div className="flex justify-between items-center">
                <span className="text-base font-bold text-foreground">差引支給額</span>
                <span className="text-2xl font-bold text-primary">{formatYen(displayRecord.netWage)}</span>
              </div>
            </div>

            {/* PDFダウンロードボタン */}
            <Button
              variant="outline"
              className="w-full"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
            >
              <Download className="w-4 h-4 mr-2" />
              {isGeneratingPdf ? "PDF生成中..." : "給与明細をPDFでダウンロード"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
