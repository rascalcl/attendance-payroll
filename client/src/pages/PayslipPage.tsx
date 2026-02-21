import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";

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

export default function PayslipPage() {
  const { user } = useAuth();
  const isAdminOrAccounting = user?.role === "admin" || user?.role === "accounting";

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
                  { label: "時給", value: formatYen(displayRecord.hourlyWage) },
                  { label: "通常勤務給与額", value: formatYen(displayRecord.normalWage) },
                  { label: "残業給与額", value: formatYen(displayRecord.overtimeWage) },
                  { label: "交通費計", value: formatYen(displayRecord.transportationFee) },
                  { label: "調整金", value: formatYen(displayRecord.adjustmentAmount) },
                ].map(({ label, value }) => (
                  <div key={label} className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">{label}</span>
                    <span className="text-sm font-medium text-foreground">{value}</span>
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
                  { label: "市県民税", value: formatYen(displayRecord.residentTax) },
                  { label: "源泉徴収税額", value: formatYen(displayRecord.withholdingTax) },
                  { label: "雇用保険金額", value: formatYen(displayRecord.employmentInsurance) },
                  { label: "健康保険", value: formatYen(displayRecord.healthInsurance) },
                  { label: "厚生年金", value: formatYen(displayRecord.pensionInsurance) },
                  { label: "所得税", value: formatYen(displayRecord.incomeTax) },
                  { label: "還付金", value: formatYen(displayRecord.refund) },
                  { label: "年末調整額", value: formatYen(displayRecord.yearEndAdjustment) },
                ].map(({ label, value }) => (
                  <div key={label} className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">{label}</span>
                    <span className="text-sm font-medium text-foreground">{value}</span>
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
          </div>
        </div>
      )}
    </div>
  );
}
