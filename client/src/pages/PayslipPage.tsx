import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { Download, ChevronDown, ChevronUp } from "lucide-react";

function formatYen(n: number | string | null | undefined) {
  return `¥${Number(n ?? 0).toLocaleString()}`;
}

function formatMinutes(m: number | null | undefined) {
  if (m == null) return "-";
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${h}:${String(min).padStart(2, "0")}`;
}

/** UTC+9（JST）で時刻を HH:MM 形式に変換 */
function toJSTTime(d: Date | string | null | undefined): string {
  if (!d) return "-";
  const dt = d instanceof Date ? d : new Date(d);
  const jst = new Date(dt.getTime() + 9 * 60 * 60 * 1000);
  const h = String(jst.getUTCHours()).padStart(2, "0");
  const m = String(jst.getUTCMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

/** UTC+9（JST）で日付を MM/DD 形式に変換 */
function toJSTDate(d: Date | string | null | undefined): string {
  if (!d) return "-";
  const dt = d instanceof Date ? d : new Date(d);
  const jst = new Date(dt.getTime() + 9 * 60 * 60 * 1000);
  const mo = String(jst.getUTCMonth() + 1).padStart(2, "0");
  const day = String(jst.getUTCDate()).padStart(2, "0");
  return `${mo}/${day}`;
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
  const rawMin = record.rawWorkMinutes ?? (record.normalWorkMinutes + record.overtimeMinutes);
  const truncMin = (record.normalWorkMinutes ?? 0) + (record.overtimeMinutes ?? 0);
  addRow("Total Hours (raw)", formatMinutes(rawMin));
  addRow("Total Hours (truncated)", formatMinutes(truncMin));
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
  addRow("Refund", formatYen(record.refund));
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

  const filename = `payslip_${employee?.name ?? "employee"}_${yearMonth}.pdf`;
  doc.save(filename);
}

export default function PayslipPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const isAdminOrAccounting = user?.role === "admin" || user?.role === "accounting";
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [showAttendance, setShowAttendance] = useState(false);

  const now = new Date();
  const defaultYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [yearMonth, setYearMonth] = useState(defaultYM);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | undefined>();

  const employees = trpc.employees.list.useQuery(undefined, { enabled: isAdminOrAccounting });

  const adminPayslip = trpc.payroll.list.useQuery(
    { employeeId: selectedEmployeeId, yearMonth },
    { enabled: isAdminOrAccounting && !!selectedEmployeeId }
  );

  const myPayslip = trpc.payroll.getMyPayslip.useQuery(
    { yearMonth },
    { enabled: !isAdminOrAccounting }
  );

  // 管理者のみ：出退勤記録を取得（選択した従業員・選択した年月）
  const attendanceRecords = trpc.attendance.list.useQuery(
    { employeeId: selectedEmployeeId, yearMonth },
    { enabled: isAdmin && !!selectedEmployeeId && showAttendance }
  );

  const ymOptions = getYearMonthOptions();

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

  // 切り捨て前の分数
  const rawNormalMin = displayRecord
    ? (displayRecord.rawNormalWorkMinutes ?? displayRecord.normalWorkMinutes ?? 0)
    : 0;
  const rawOvertimeMin = displayRecord
    ? (displayRecord.rawOvertimeMinutes ?? displayRecord.overtimeMinutes ?? 0)
    : 0;
  const rawMin = rawNormalMin + rawOvertimeMin;
  const truncNormalMin = displayRecord ? (displayRecord.normalWorkMinutes ?? 0) : 0;
  const truncOvertimeMin = displayRecord ? (displayRecord.overtimeMinutes ?? 0) : 0;
  const truncMin = truncNormalMin + truncOvertimeMin;
  const cutNormalMin = rawNormalMin - truncNormalMin;
  const cutOvertimeMin = rawOvertimeMin - truncOvertimeMin;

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
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">出勤日数</span>
                  <span className="text-sm font-medium text-foreground">{displayRecord.workDays ?? 0}日</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">通常勤務時間</span>
                  <span className="text-sm font-medium text-foreground">{formatMinutes(displayRecord.normalWorkMinutes)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">残業勤務時間</span>
                  <span className="text-sm font-medium text-foreground">{formatMinutes(displayRecord.overtimeMinutes)}</span>
                </div>
                {/* 15分切り捨て根拠 */}
                <div className="mt-2 rounded-lg bg-muted/50 px-3 py-2.5 space-y-1.5 border border-border/60">
                  <p className="text-xs font-semibold text-muted-foreground">　15分単位切り捨ての内訳】</p>
                  {/* 通常労働時間 */}
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">通常労働時間</p>
                    <div className="flex justify-between text-xs text-muted-foreground pl-2">
                      <span>切り捨て前</span>
                      <span className="font-medium">{formatMinutes(rawNormalMin)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-muted-foreground pl-2">
                      <span>切り捨て分</span>
                      <span className="font-medium text-orange-500">－{cutNormalMin}分</span>
                    </div>
                    <div className="flex justify-between text-xs font-semibold text-foreground pl-2">
                      <span>計算対象（切り捨て後）</span>
                      <span>{formatMinutes(truncNormalMin)}</span>
                    </div>
                  </div>
                  {/* 残業時間 */}
                  <div className="space-y-1 border-t border-border/40 pt-1.5">
                    <p className="text-xs font-medium text-muted-foreground">残業時間</p>
                    <div className="flex justify-between text-xs text-muted-foreground pl-2">
                      <span>切り捨て前</span>
                      <span className="font-medium">{formatMinutes(rawOvertimeMin)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-muted-foreground pl-2">
                      <span>切り捨て分</span>
                      <span className="font-medium text-orange-500">－{cutOvertimeMin}分</span>
                    </div>
                    <div className="flex justify-between text-xs font-semibold text-foreground pl-2">
                      <span>計算対象（切り捨て後）</span>
                      <span>{formatMinutes(truncOvertimeMin)}</span>
                    </div>
                  </div>
                  {/* 合計 */}
                  <div className="flex justify-between text-xs font-bold text-foreground border-t border-border/60 pt-1.5">
                    <span>合計（切り捨て後）</span>
                    <span>{formatMinutes(truncMin)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground/70 leading-relaxed">
                    通常労働時間・残業時間それぞれの月合計を独立に15分単位で切り捨てて給与計算に使用します。
                  </p>
                </div>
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
                  { label: "源泉徴収税額", value: formatYen(displayRecord.withholdingTax), note: displayRecord.withholdingNote },
                  { label: "雇用保険金額", value: formatYen(displayRecord.employmentInsurance), note: null },
                  { label: "健康保険金額", value: formatYen(displayRecord.healthInsurance), note: null },
                  { label: "厚生年金", value: formatYen(displayRecord.pensionInsurance), note: null },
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

            {/* 出退勤記録一覧（管理者のみ） */}
            {isAdmin && (
              <>
                <Separator />
                <div>
                  <button
                    onClick={() => setShowAttendance((v) => !v)}
                    className="flex items-center justify-between w-full text-left"
                  >
                    <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wide">
                      出退勤記録一覧（計算根拠）
                    </h3>
                    {showAttendance ? (
                      <ChevronUp className="w-4 h-4 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-muted-foreground" />
                    )}
                  </button>

                  {showAttendance && (
                    <div className="mt-3">
                      {attendanceRecords.isLoading ? (
                        <p className="text-xs text-muted-foreground text-center py-4">読み込み中...</p>
                      ) : !attendanceRecords.data || attendanceRecords.data.length === 0 ? (
                        <p className="text-xs text-muted-foreground text-center py-4">記録がありません</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs border-collapse">
                            <thead>
                              <tr className="border-b border-border">
                                <th className="text-left py-1.5 px-1 text-muted-foreground font-medium">日付</th>
                                <th className="text-center py-1.5 px-1 text-muted-foreground font-medium">出勤</th>
                                <th className="text-center py-1.5 px-1 text-muted-foreground font-medium">退勤</th>
                                <th className="text-center py-1.5 px-1 text-muted-foreground font-medium">休憩</th>
                                <th className="text-right py-1.5 px-1 text-muted-foreground font-medium">勤務</th>
                              </tr>
                            </thead>
                            <tbody>
                              {attendanceRecords.data.map((item: any) => {
                                const rec = item.record ?? item;
                                const checkIn = rec.checkIn ? new Date(rec.checkIn) : null;
                                const checkOut = rec.checkOut ? new Date(rec.checkOut) : null;
                                const workMin = checkIn && checkOut
                                  ? Math.max(0, Math.round((checkOut.getTime() - checkIn.getTime()) / 60000 - (rec.breakMinutes ?? 60)))
                                  : null;
                                return (
                                  <tr key={rec.id} className="border-b border-border/50 hover:bg-muted/30">
                                    <td className="py-1.5 px-1 text-foreground">{toJSTDate(checkIn)}</td>
                                    <td className="py-1.5 px-1 text-center text-foreground">{toJSTTime(checkIn)}</td>
                                    <td className="py-1.5 px-1 text-center text-foreground">{checkOut ? toJSTTime(checkOut) : "－"}</td>
                                    <td className="py-1.5 px-1 text-center text-muted-foreground">{rec.breakMinutes ?? 60}分</td>
                                    <td className="py-1.5 px-1 text-right font-medium text-foreground">
                                      {workMin != null ? formatMinutes(workMin) : "－"}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                            <tfoot>
                              <tr className="border-t-2 border-border">
                                <td colSpan={4} className="py-1.5 px-1 text-right font-semibold text-foreground">合計（切り捨て前）</td>
                                <td className="py-1.5 px-1 text-right font-bold text-foreground">{formatMinutes(rawMin)}</td>
                              </tr>
                              <tr>
                                <td colSpan={4} className="py-1.5 px-1 text-right font-semibold text-foreground">合計（15分切り捨て後）</td>
                                <td className="py-1.5 px-1 text-right font-bold text-primary">{formatMinutes(truncMin)}</td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}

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
