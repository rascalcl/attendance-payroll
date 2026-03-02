import { useState, useEffect, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { format } from "date-fns";

// ─── 型定義 ──────────────────────────────────────────────────────────────────

type Employee = {
  id: number;
  name: string;
  employeeCode: string;
  hourlyWage?: string | null;
};

// ─── 従業員選択 ───────────────────────────────────────────────────────────────

function EmployeeSelector({
  selectedId,
  onSelect,
}: {
  selectedId: number | null;
  onSelect: (id: number) => void;
}) {
  const { data: employees = [] } = trpc.employees.list.useQuery();

  return (
    <div className="mb-6">
      <Label className="text-sm font-medium text-muted-foreground mb-2 block">従業員を選択</Label>
      <div className="flex flex-wrap gap-2">
        {(employees as Employee[]).map((emp) => (
          <Button
            key={emp.id}
            variant={selectedId === emp.id ? "default" : "outline"}
            size="sm"
            onClick={() => onSelect(emp.id)}
          >
            {emp.name}
          </Button>
        ))}
      </div>
    </div>
  );
}

// ─── 時給履歴タブ ─────────────────────────────────────────────────────────────

function WageHistoryTab({ employeeId }: { employeeId: number }) {
  const utils = trpc.useUtils();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    wageType: "hourly" as "hourly" | "monthly",
    hourlyWage: "",
    overtimeWageRate: "1.25",
    effectiveFrom: format(new Date(), "yyyy-MM-dd"),
    note: "",
  });

  const { data: histories = [] } = trpc.wageSettings.getHistories.useQuery({ employeeId });
  const addHistory = trpc.wageSettings.addHistory.useMutation({
    onSuccess: () => {
      toast.success("時給履歴を追加しました");
      utils.wageSettings.getHistories.invalidate({ employeeId });
      setShowForm(false);
      setForm({ wageType: "hourly", hourlyWage: "", overtimeWageRate: "1.25", effectiveFrom: format(new Date(), "yyyy-MM-dd"), note: "" });
    },
    onError: (e) => toast.error(e.message),
  });

  const handleSubmit = () => {
    if (!form.hourlyWage) return toast.error("金額を入力してください");
    addHistory.mutate({
      employeeId,
      wageType: form.wageType,
      hourlyWage: Number(form.hourlyWage),
      overtimeWageRate: Number(form.overtimeWageRate),
      effectiveFrom: form.effectiveFrom,
      note: form.note || undefined,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <p className="text-sm text-muted-foreground">
          時給・月給の変更履歴です。新しい履歴を追加すると、その日以降の給与計算に適用されます。過去の計算結果は変わりません。
        </p>
        <Button size="sm" onClick={() => setShowForm(true)}>+ 新規追加</Button>
      </div>

      {(histories as any[]).length === 0 ? (
        <div className="text-center py-8 text-muted-foreground text-sm">
          時給履歴がありません。「新規追加」から登録してください。
        </div>
      ) : (
        <div className="space-y-2">
          {(histories as any[]).map((h, i) => (
            <Card key={h.id} className={i === 0 ? "border-primary" : ""}>
              <CardContent className="p-4">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-lg">
                        ¥{Number(h.hourlyWage).toLocaleString()}
                        {h.wageType === "hourly" ? "/時" : "/月"}
                      </span>
                      {i === 0 && <Badge variant="default" className="text-xs">現在適用中</Badge>}
                    </div>
                    <div className="text-sm text-muted-foreground mt-1">
                      残業割増率: {Number(h.overtimeWageRate)}倍
                      （残業単価: ¥{Math.floor(Number(h.hourlyWage) * Number(h.overtimeWageRate)).toLocaleString()}/時）
                    </div>
                    {h.note && <div className="text-sm text-muted-foreground mt-1">備考: {h.note}</div>}
                  </div>
                  <div className="text-right text-sm text-muted-foreground">
                    <div>適用開始</div>
                    <div className="font-medium">{h.effectiveFrom instanceof Date
                      ? format(h.effectiveFrom, "yyyy/MM/dd")
                      : String(h.effectiveFrom).split("T")[0]}</div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>時給履歴を追加</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>給与タイプ</Label>
              <Select value={form.wageType} onValueChange={(v) => setForm({ ...form, wageType: v as "hourly" | "monthly" })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="hourly">時給</SelectItem>
                  <SelectItem value="monthly">月給</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>金額（円）</Label>
              <Input
                type="number"
                value={form.hourlyWage}
                onChange={(e) => setForm({ ...form, hourlyWage: e.target.value })}
                placeholder={form.wageType === "hourly" ? "例: 1200" : "例: 250000"}
              />
            </div>
            <div>
              <Label>残業割増率（倍）</Label>
              <Input
                type="number"
                step="0.01"
                value={form.overtimeWageRate}
                onChange={(e) => setForm({ ...form, overtimeWageRate: e.target.value })}
                placeholder="例: 1.25"
              />
              <p className="text-xs text-muted-foreground mt-1">
                法定割増率は1.25倍（月60時間超は1.5倍）
              </p>
            </div>
            <div>
              <Label>適用開始日</Label>
              <Input
                type="date"
                value={form.effectiveFrom}
                onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })}
              />
            </div>
            <div>
              <Label>備考（任意）</Label>
              <Input
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                placeholder="例: 昇給、最低賃金改定 等"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)}>キャンセル</Button>
            <Button onClick={handleSubmit} disabled={addHistory.isPending}>
              {addHistory.isPending ? "追加中..." : "追加"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── 交通費設定タブ ───────────────────────────────────────────────────────────

function TransportationTab({ employeeId }: { employeeId: number }) {

  const utils = trpc.useUtils();
  const [form, setForm] = useState({
    distanceKm: "",
    dailyAmount: "",
    calculationType: "daily" as "daily" | "monthly",
    effectiveFrom: format(new Date(), "yyyy-MM-dd"),
    note: "",
  });

  const { data: settings = [] } = trpc.wageSettings.getTransportation.useQuery({ employeeId });
  const upsert = trpc.wageSettings.upsertTransportation.useMutation({
    onSuccess: () => {
      toast.success("交通費設定を保存しました");
      utils.wageSettings.getTransportation.invalidate({ employeeId });
    },
    onError: (e) => toast.error(e.message),
  });

  const handleSubmit = () => {
    if (!form.dailyAmount) return toast.error(form.calculationType === "daily" ? "日額を入力してください" : "月額を入力してください");
    upsert.mutate({
      employeeId,
      distanceKm: Number(form.distanceKm) || 0,
      dailyAmount: Number(form.dailyAmount),
      calculationType: form.calculationType,
      effectiveFrom: form.effectiveFrom,
      note: form.note || undefined,
    });
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        交通費の計算方式を選択してください。「日額×出勤日数」または「月額固定」から選べます。
      </p>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">新しい交通費設定を追加</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label className="text-sm font-medium">計算方式</Label>
            <div className="flex gap-6 mt-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="calculationType"
                  value="daily"
                  checked={form.calculationType === "daily"}
                  onChange={() => setForm({ ...form, calculationType: "daily" })}
                  className="accent-primary"
                />
                <span className="text-sm">日額 × 出勤日数</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="calculationType"
                  value="monthly"
                  checked={form.calculationType === "monthly"}
                  onChange={() => setForm({ ...form, calculationType: "monthly" })}
                  className="accent-primary"
                />
                <span className="text-sm">月額固定</span>
              </label>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>距離（km）</Label>
              <Input
                type="number"
                step="0.1"
                value={form.distanceKm}
                onChange={(e) => setForm({ ...form, distanceKm: e.target.value })}
                placeholder="例: 15.5"
              />
            </div>
            <div>
              <Label>{form.calculationType === "daily" ? "1日あたりの金額（円）" : "月額（円）"}</Label>
              <Input
                type="number"
                value={form.dailyAmount}
                onChange={(e) => setForm({ ...form, dailyAmount: e.target.value })}
                placeholder={form.calculationType === "daily" ? "例: 500" : "例: 10000"}
              />
            </div>
          </div>
          <div>
            <Label>適用開始日</Label>
            <Input
              type="date"
              value={form.effectiveFrom}
              onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })}
            />
          </div>
          <div>
            <Label>備考（任意）</Label>
            <Input
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              placeholder="例: 定期代変更、引越し等"
            />
          </div>
          <Button onClick={handleSubmit} disabled={upsert.isPending}>
            {upsert.isPending ? "保存中..." : "保存"}
          </Button>
        </CardContent>
      </Card>

      <div className="space-y-2">
        <h3 className="text-sm font-medium">設定履歴</h3>
        {(settings as any[]).length === 0 ? (
          <div className="text-center py-4 text-muted-foreground text-sm">
            交通費設定がありません
          </div>
        ) : (
          (settings as any[]).map((s, i) => (
            <Card key={s.id} className={i === 0 ? "border-primary" : ""}>
              <CardContent className="p-4">
                <div className="flex justify-between items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">
                        ¥{Number(s.dailyAmount).toLocaleString()}
                        {s.calculationType === "monthly" ? "/月（固定）" : "/日"}
                      </span>
                      {i === 0 && <Badge variant="default" className="text-xs">現在適用中</Badge>}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      距離: {Number(s.distanceKm)}km
                      {s.note && ` / ${s.note}`}
                    </div>
                  </div>
                  <div className="text-right text-sm text-muted-foreground">
                    <div>適用開始</div>
                    <div className="font-medium">{s.effectiveFrom instanceof Date
                      ? format(s.effectiveFrom, "yyyy/MM/dd")
                      : String(s.effectiveFrom).split("T")[0]}</div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}

// ─── 源泉徴収設定タブ ─────────────────────────────────────────────────────────

function WithholdingTaxTab({ employeeId }: { employeeId: number }) {

  const utils = trpc.useUtils();
  const [previewWage, setPreviewWage] = useState("");

  const { data: taxSetting } = trpc.wageSettings.getTaxSetting.useQuery({ employeeId });
  const [form, setForm] = useState({
    dependents: taxSetting?.dependents ?? 0,
    useWithholdingTable: taxSetting?.useWithholdingTable ?? true,
    fixedWithholdingTax: taxSetting?.fixedWithholdingTax ? String(taxSetting.fixedWithholdingTax) : "0",
  });

  const { data: preview } = trpc.wageSettings.calculateWithholding.useQuery(
    { grossWage: Number(previewWage) || 0, dependents: form.dependents },
    { enabled: !!previewWage && Number(previewWage) > 0 }
  );

  const upsert = trpc.wageSettings.upsertTaxSetting.useMutation({
    onSuccess: () => {
      toast.success("税設定を保存しました");
      utils.wageSettings.getTaxSetting.invalidate({ employeeId });
    },
    onError: (e) => toast.error(e.message),
  });

  const handleSubmit = () => {
    upsert.mutate({
      employeeId,
      dependents: form.dependents,
      useWithholdingTable: form.useWithholdingTable,
      fixedWithholdingTax: Number(form.fixedWithholdingTax) || 0,
    });
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        源泉徴収税額は令和7年分の国税庁税額表（月額表）を使用して自動計算されます。
      </p>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">源泉徴収設定</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <Label>税額表を使用して自動計算</Label>
              <p className="text-xs text-muted-foreground">OFFにすると固定額を使用します</p>
            </div>
            <Switch
              checked={form.useWithholdingTable}
              onCheckedChange={(v) => setForm({ ...form, useWithholdingTable: v })}
            />
          </div>

          {form.useWithholdingTable ? (
            <div>
              <Label>扶養親族等の数</Label>
              <Select
                value={String(form.dependents)}
                onValueChange={(v) => setForm({ ...form, dependents: Number(v) })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n}人{n === 7 ? "以上" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div>
              <Label>固定源泉徴収額（円）</Label>
              <Input
                type="number"
                value={form.fixedWithholdingTax}
                onChange={(e) => setForm({ ...form, fixedWithholdingTax: e.target.value })}
                placeholder="例: 5000"
              />
            </div>
          )}

          <Button onClick={handleSubmit} disabled={upsert.isPending}>
            {upsert.isPending ? "保存中..." : "保存"}
          </Button>
        </CardContent>
      </Card>

      {form.useWithholdingTable && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">税額プレビュー</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label>社保控除後の月額給与（円）</Label>
              <Input
                type="number"
                value={previewWage}
                onChange={(e) => setPreviewWage(e.target.value)}
                placeholder="例: 200000"
              />
            </div>
            {preview && previewWage && (
              <div className="p-3 bg-muted rounded-lg">
                <div className="text-sm text-muted-foreground">源泉徴収税額（甲欄・扶養{form.dependents}人）</div>
                <div className="text-2xl font-bold">¥{preview.withholdingTax.toLocaleString()}</div>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// ─── 還付・追徴タブ ───────────────────────────────────────────────────────────

function AdjustmentsTab({ employeeId }: { employeeId: number }) {

  const utils = trpc.useUtils();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    adjustmentType: "refund" as "refund" | "surcharge",
    amount: "",
    reason: "",
    targetYearMonth: format(new Date(), "yyyy-MM"),
  });

  const { data: adjustments = [] } = trpc.payrollAdjustments.list.useQuery({ employeeId });
  const add = trpc.payrollAdjustments.add.useMutation({
    onSuccess: () => {
      toast.success("調整を追加しました");
      utils.payrollAdjustments.list.invalidate({ employeeId });
      setShowForm(false);
      setForm({ adjustmentType: "refund", amount: "", reason: "", targetYearMonth: format(new Date(), "yyyy-MM") });
    },
    onError: (e) => toast.error(e.message),
  });
  const del = trpc.payrollAdjustments.delete.useMutation({
    onSuccess: () => {
      toast.success("調整を削除しました");
      utils.payrollAdjustments.list.invalidate({ employeeId });
    },
    onError: (e) => toast.error(e.message),
  });

  const handleSubmit = () => {
    if (!form.amount || !form.reason) {
      return toast.error("金額と理由を入力してください");
    }
    add.mutate({
      employeeId,
      adjustmentType: form.adjustmentType,
      amount: Number(form.amount),
      reason: form.reason,
      targetYearMonth: form.targetYearMonth,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <p className="text-sm text-muted-foreground">
          還付（過剰徴収の返金）や追徴（不足分の徴収）を登録します。給与計算時に自動で反映され、適用後は「適用済み」になります。
        </p>
        <Button size="sm" onClick={() => setShowForm(true)}>+ 追加</Button>
      </div>

      {(adjustments as any[]).length === 0 ? (
        <div className="text-center py-8 text-muted-foreground text-sm">
          調整項目がありません
        </div>
      ) : (
        <div className="space-y-2">
          {(adjustments as any[]).map((adj) => (
            <Card key={adj.id}>
              <CardContent className="p-4">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant={adj.adjustmentType === "refund" ? "default" : "destructive"}>
                        {adj.adjustmentType === "refund" ? "還付" : "追徴"}
                      </Badge>
                      <span className="font-semibold">¥{Number(adj.amount).toLocaleString()}</span>
                      {adj.appliedYearMonth ? (
                        <Badge variant="secondary" className="text-xs">適用済み ({adj.appliedYearMonth})</Badge>
                      ) : (
                        <Badge variant="outline" className="text-xs">未適用</Badge>
                      )}
                    </div>
                    <div className="text-sm text-muted-foreground mt-1">{adj.reason}</div>
                    <div className="text-xs text-muted-foreground">対象月: {adj.targetYearMonth}</div>
                  </div>
                  {!adj.appliedYearMonth && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => del.mutate({ id: adj.id })}
                    >
                      削除
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>還付・追徴を追加</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>種別</Label>
              <Select
                value={form.adjustmentType}
                onValueChange={(v) => setForm({ ...form, adjustmentType: v as "refund" | "surcharge" })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="refund">還付（返金）</SelectItem>
                  <SelectItem value="surcharge">追徴（追加徴収）</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>金額（円）</Label>
              <Input
                type="number"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="例: 3000"
              />
            </div>
            <div>
              <Label>理由</Label>
              <Input
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                placeholder="例: 源泉徴収過剰分、年末調整還付等"
              />
            </div>
            <div>
              <Label>対象年月</Label>
              <Input
                type="month"
                value={form.targetYearMonth}
                onChange={(e) => setForm({ ...form, targetYearMonth: e.target.value })}
              />
              <p className="text-xs text-muted-foreground mt-1">
                この年月の給与計算時に自動で反映されます
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)}>キャンセル</Button>
            <Button onClick={handleSubmit} disabled={add.isPending}>
              {add.isPending ? "追加中..." : "追加"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── 市県民税タブ ─────────────────────────────────────────────────────
function ResidentTaxTab({ employeeId }: { employeeId: number }) {
  const utils = trpc.useUtils();
  const { data: allSettings, isLoading } = trpc.residentTax.getAll.useQuery({ employeeId });
  const now = new Date();
  const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  // 単月追加・更新フォーム
  const [form, setForm] = useState({ yearMonth: currentYearMonth, monthlyAmount: "", note: "" });

  // 一括入力フォーム（年度・月範囲・金額・備考）
  const [bulkForm, setBulkForm] = useState({
    startYearMonth: `${now.getFullYear()}-06`,
    endYearMonth: `${now.getFullYear() + 1}-05`,
    monthlyAmount: "",
    note: "",
  });
  const [showBulk, setShowBulk] = useState(false);

  const upsert = trpc.residentTax.upsert.useMutation({
    onSuccess: () => {
      toast.success("市県民税設定を保存しました");
      utils.residentTax.getAll.invalidate({ employeeId });
      setForm({ yearMonth: currentYearMonth, monthlyAmount: "", note: "" });
    },
    onError: (e) => toast.error(e.message),
  });

  const upsertBulk = trpc.residentTax.upsertBulk.useMutation({
    onSuccess: (res) => {
      toast.success(`${res.count}ヶ月分の市県民税設定を一括保存しました`);
      utils.residentTax.getAll.invalidate({ employeeId });
      setShowBulk(false);
    },
    onError: (e) => toast.error(e.message),
  });

  const deleteMut = trpc.residentTax.delete.useMutation({
    onSuccess: () => {
      toast.success("削除しました");
      utils.residentTax.getAll.invalidate({ employeeId });
    },
    onError: (e) => toast.error(e.message),
  });

  // 一括入力の年月範囲からentriesを生成
  const handleBulkSave = () => {
    const [sy, sm] = bulkForm.startYearMonth.split("-").map(Number);
    const [ey, em] = bulkForm.endYearMonth.split("-").map(Number);
    const entries: { yearMonth: string; monthlyAmount: number; note?: string }[] = [];
    let y = sy, m = sm;
    while (y < ey || (y === ey && m <= em)) {
      entries.push({
        yearMonth: `${y}-${String(m).padStart(2, "0")}`,
        monthlyAmount: Number(bulkForm.monthlyAmount) || 0,
        note: bulkForm.note || undefined,
      });
      m++;
      if (m > 12) { m = 1; y++; }
      if (entries.length > 60) break; // 安全上限
    }
    if (entries.length === 0) { toast.error("有効な期間を入力してください"); return; }
    upsertBulk.mutate({ employeeId, entries });
  };

  // 年度別グループ化（日本の住民税年度は6月〜翌5月）
  type ResidentTaxEntry = NonNullable<typeof allSettings>[number];
  const grouped = useMemo(() => {
    if (!allSettings) return {} as Record<string, ResidentTaxEntry[]>;
    const map: Record<string, ResidentTaxEntry[]> = {};
    for (const s of allSettings) {
      const [y, m] = s.yearMonth.split("-").map(Number);
      const fiscalYear = m >= 6 ? y : y - 1;
      const key = `${fiscalYear}年度（${fiscalYear}/6〜${fiscalYear + 1}/5）`;
      if (!map[key]) map[key] = [];
      map[key].push(s);
    }
    return map;
  }, [allSettings]);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        市県民税（住民税）は年月ごとに金額を設定できます。給与計算時は対象年月の設定を自動参照します。住民税の年度は通常6月〜翌5月です。
      </p>

      {/* 単月追加・更新フォーム */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">市県民税設定を追加・更新</CardTitle>
            <Button size="sm" variant="outline" onClick={() => setShowBulk(!showBulk)}>
              {showBulk ? "単月入力に戻す" : "一括入力（年度分）"}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {!showBulk ? (
            <>
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <Label>対象年月</Label>
                  <Input type="month" value={form.yearMonth} onChange={(e) => setForm({ ...form, yearMonth: e.target.value })} />
                </div>
                <div>
                  <Label>月額住民税（円）</Label>
                  <Input type="number" value={form.monthlyAmount} onChange={(e) => setForm({ ...form, monthlyAmount: e.target.value })} placeholder="例: 5600" />
                </div>
                <div>
                  <Label>備考（任意）</Label>
                  <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="例: 令和7年度分" />
                </div>
              </div>
              <Button onClick={() => upsert.mutate({ employeeId, yearMonth: form.yearMonth, monthlyAmount: Number(form.monthlyAmount) || 0, note: form.note || undefined })} disabled={upsert.isPending}>
                {upsert.isPending ? "保存中..." : "追加・更新"}
              </Button>
            </>
          ) : (
            <>
              <p className="text-xs text-muted-foreground bg-muted rounded p-2">指定した期間の全月に同じ金額を一括設定します。既存データは上書きされます。</p>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>開始年月</Label>
                  <Input type="month" value={bulkForm.startYearMonth} onChange={(e) => setBulkForm({ ...bulkForm, startYearMonth: e.target.value })} />
                </div>
                <div>
                  <Label>終了年月</Label>
                  <Input type="month" value={bulkForm.endYearMonth} onChange={(e) => setBulkForm({ ...bulkForm, endYearMonth: e.target.value })} />
                </div>
                <div>
                  <Label>月額住民税（円）</Label>
                  <Input type="number" value={bulkForm.monthlyAmount} onChange={(e) => setBulkForm({ ...bulkForm, monthlyAmount: e.target.value })} placeholder="例: 5600" />
                </div>
                <div>
                  <Label>備考（任意）</Label>
                  <Input value={bulkForm.note} onChange={(e) => setBulkForm({ ...bulkForm, note: e.target.value })} placeholder="例: 令和7年度分" />
                </div>
              </div>
              <Button onClick={handleBulkSave} disabled={upsertBulk.isPending}>
                {upsertBulk.isPending ? "保存中..." : "一括保存"}
              </Button>
            </>
          )}
        </CardContent>
      </Card>

      {/* 設定履歴（年度別グループ） */}
      {isLoading ? (
        <div className="text-center py-4 text-sm text-muted-foreground">読み込み中...</div>
      ) : allSettings && allSettings.length > 0 ? (
        <div className="space-y-3">
          {Object.entries(grouped).map(([fiscalLabel, settings]) => (
            <Card key={fiscalLabel}>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">{fiscalLabel}</CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-1.5">対象年月</th>
                      <th className="text-right py-1.5">月額</th>
                      <th className="text-left py-1.5 pl-4">備考</th>
                      <th className="py-1.5"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {settings.map((s) => (
                      <tr key={s.id} className="border-b last:border-0 hover:bg-muted/30">
                        <td className="py-1.5">{s.yearMonth}</td>
                        <td className="text-right py-1.5 font-mono">¥{Number(s.monthlyAmount).toLocaleString()}</td>
                        <td className="py-1.5 pl-4 text-muted-foreground text-xs">{s.note ?? "-"}</td>
                        <td className="py-1.5 text-right">
                          <div className="flex gap-1 justify-end">
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setForm({ yearMonth: s.yearMonth, monthlyAmount: String(s.monthlyAmount), note: s.note ?? "" })}>
                              編集
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive hover:text-destructive" onClick={() => { if (confirm(`${s.yearMonth}の住民税設定を削除しますか？`)) deleteMut.mutate({ employeeId, yearMonth: s.yearMonth }); }}>
                              削除
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="text-center py-6 text-sm text-muted-foreground bg-muted/30 rounded-lg">
          まだ設定がありません。上のフォームから追加してください。
        </div>
      )}
    </div>
  );
}
// ─── 雇用保険タブ ─────────────────────────────────────────────────────
function EmploymentInsuranceTab({ employeeId }: { employeeId: number }) {
  const utils = trpc.useUtils();
  const { data: setting } = trpc.employmentInsurance.get.useQuery({ employeeId });
  const [form, setForm] = useState({
    isApplicable: true,
    calculationType: "rate" as "rate" | "fixed",
    rate: "0.006",
    fixedAmount: "0",
  });
  useEffect(() => {
    if (setting) {
      setForm({
        isApplicable: setting.isApplicable,
        calculationType: setting.calculationType as "rate" | "fixed",
        rate: String(setting.rate),
        fixedAmount: String(setting.fixedAmount),
      });
    }
  }, [setting]);
  const upsert = trpc.employmentInsurance.upsert.useMutation({
    onSuccess: () => {
      toast.success("雇用保険設定を保存しました");
      utils.employmentInsurance.get.invalidate({ employeeId });
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        雇用保険料の適用有無と計算方式を設定します。料率計算の場合、総支給額×料率で自動計算されます。
      </p>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">雇用保険設定</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {setting && (
            <div className="p-3 bg-muted rounded-lg text-sm">
              <div className="text-muted-foreground">現在の設定</div>
              <div className="font-semibold">
                {!setting.isApplicable ? "適用なし" :
                  setting.calculationType === "rate"
                    ? `料率 ${(Number(setting.rate) * 100).toFixed(2)}%（総支給額×${Number(setting.rate)}）`
                    : `固定額 ¥${Number(setting.fixedAmount).toLocaleString()}`
                }
              </div>
            </div>
          )}
          <div className="flex items-center justify-between">
            <div>
              <Label>雇用保険を適用する</Label>
              <p className="text-xs text-muted-foreground">OFFにすると控除されません</p>
            </div>
            <Switch
              checked={form.isApplicable}
              onCheckedChange={(v) => setForm({ ...form, isApplicable: v })}
            />
          </div>
          {form.isApplicable && (
            <>
              <div>
                <Label>計算方式</Label>
                <Select
                  value={form.calculationType}
                  onValueChange={(v) => setForm({ ...form, calculationType: v as "rate" | "fixed" })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="rate">料率計算（総支給額×料率）</SelectItem>
                    <SelectItem value="fixed">固定額</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {form.calculationType === "rate" ? (
                <div>
                  <Label>料率（例: 0.006 = 0.6%）</Label>
                  <Input
                    type="number"
                    step="0.001"
                    value={form.rate}
                    onChange={(e) => setForm({ ...form, rate: e.target.value })}
                    placeholder="0.006"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    令和7年度の雇用保険料（被保険者負担分）: 一般0.6%、建設業0.7%、農林漁業0.7%
                  </p>
                </div>
              ) : (
                <div>
                  <Label>固定額（円）</Label>
                  <Input
                    type="number"
                    value={form.fixedAmount}
                    onChange={(e) => setForm({ ...form, fixedAmount: e.target.value })}
                    placeholder="例: 1200"
                  />
                </div>
              )}
            </>
          )}
          <Button
            onClick={() =>
              upsert.mutate({
                employeeId,
                isApplicable: form.isApplicable,
                calculationType: form.calculationType,
                rate: Number(form.rate) || 0.006,
                fixedAmount: Number(form.fixedAmount) || 0,
              })
            }
            disabled={upsert.isPending}
          >
            {upsert.isPending ? "保存中..." : "保存"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

/// ─── 社会保険タブ ─────────────────────────────────────────────────────
function SocialInsuranceTab({ employeeId }: { employeeId: number }) {
  const utils = trpc.useUtils();
  const { data: setting } = trpc.socialInsurance.get.useQuery({ employeeId });
  const { data: payrollSettings } = trpc.payroll.settings.useQuery();
  const [form, setForm] = useState({
    isHealthInsuranceApplicable: false,
    healthInsuranceEffectiveFrom: "",
    isPensionApplicable: false,
    pensionEffectiveFrom: "",
    standardMonthlyRemunerationOverride: "",
  });

  useEffect(() => {
    if (setting) {
      setForm({
        isHealthInsuranceApplicable: setting.isHealthInsuranceApplicable ?? false,
        healthInsuranceEffectiveFrom: setting.healthInsuranceEffectiveFrom
          ? new Date(setting.healthInsuranceEffectiveFrom).toISOString().split('T')[0]
          : "",
        isPensionApplicable: setting.isPensionApplicable ?? false,
        pensionEffectiveFrom: setting.pensionEffectiveFrom
          ? new Date(setting.pensionEffectiveFrom).toISOString().split('T')[0]
          : "",
        standardMonthlyRemunerationOverride: setting.standardMonthlyRemunerationOverride
          ? String(setting.standardMonthlyRemunerationOverride)
          : "",
      });
    }
  }, [setting]);

  const upsert = trpc.socialInsurance.upsert.useMutation({
    onSuccess: () => {
      toast.success("社会保険設定を保存しました");
      utils.socialInsurance.get.invalidate({ employeeId });
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        健康保険・厚生年金の加入設定です。加入日以降の給与計算に自動適用されます。介護保険は生年月日から40歳以上の月に自動適用されます。
      </p>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">健康保険</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <Label>健康保険を適用する</Label>
              <p className="text-xs text-muted-foreground">協会けんぽ（{payrollSettings?.prefecture ?? "熊本"}県）の料率で自動計算</p>
            </div>
            <Switch
              checked={form.isHealthInsuranceApplicable}
              onCheckedChange={(v) => setForm({ ...form, isHealthInsuranceApplicable: v })}
            />
          </div>
          {form.isHealthInsuranceApplicable && (
            <div>
              <Label>加入開始年月日</Label>
              <Input
                type="date"
                value={form.healthInsuranceEffectiveFrom}
                onChange={(e) => setForm({ ...form, healthInsuranceEffectiveFrom: e.target.value })}
              />
              <p className="text-xs text-muted-foreground mt-1">この日付が含まれる給与月から適用されます</p>
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">厚生年金</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <Label>厚生年金を適用する</Label>
              <p className="text-xs text-muted-foreground">標準報酬月額から自動計算（料率9.15%）</p>
            </div>
            <Switch
              checked={form.isPensionApplicable}
              onCheckedChange={(v) => setForm({ ...form, isPensionApplicable: v })}
            />
          </div>
          {form.isPensionApplicable && (
            <div>
              <Label>加入開始年月日</Label>
              <Input
                type="date"
                value={form.pensionEffectiveFrom}
                onChange={(e) => setForm({ ...form, pensionEffectiveFrom: e.target.value })}
              />
              <p className="text-xs text-muted-foreground mt-1">この日付が含まれる給与月から適用されます</p>
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">標準報酬月額（任意）</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label>標準報酬月額の手動上書き（円）</Label>
            <Input
              type="number"
              value={form.standardMonthlyRemunerationOverride}
              onChange={(e) => setForm({ ...form, standardMonthlyRemunerationOverride: e.target.value })}
              placeholder="空欄の場合は総支給額から自動算出"
            />
            <p className="text-xs text-muted-foreground mt-1">
              空欄の場合は総支給額から標準報酬月額を自動算出します。固定等級を使用する場合は手動入力してください。
            </p>
          </div>
        </CardContent>
      </Card>
      <Button
        onClick={() =>
          upsert.mutate({
            employeeId,
            isHealthInsuranceApplicable: form.isHealthInsuranceApplicable,
            healthInsuranceEffectiveFrom: form.healthInsuranceEffectiveFrom || undefined,
            isPensionApplicable: form.isPensionApplicable,
            pensionEffectiveFrom: form.pensionEffectiveFrom || undefined,
            standardMonthlyRemunerationOverride: form.standardMonthlyRemunerationOverride
              ? Number(form.standardMonthlyRemunerationOverride)
              : undefined,
          })
        }
        disabled={upsert.isPending}
      >
        {upsert.isPending ? "保存中..." : "保存"}
      </Button>
    </div>
  );
}

/// ─── 年末調整タブ ─────────────────────────────────────────────────────
function YearEndAdjustmentTab() {
  const employees = trpc.employees.list.useQuery();
  const utils = trpc.useUtils();
  const currentYear = new Date().getFullYear();
  const [targetYear, setTargetYear] = useState(String(currentYear));
  const [targetMonth, setTargetMonth] = useState(`${currentYear}-12`);
  const [rows, setRows] = useState<Record<number, { type: "refund" | "surcharge"; amount: string }>>({});

  const bulkAdd = trpc.yearEndAdjustments.bulkAdd.useMutation({
    onSuccess: (res) => {
      toast.success(`${res.count}件の年末調整を登録しました`);
      setRows({});
      utils.payrollAdjustments.list.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const handleRowChange = (empId: number, field: "type" | "amount", value: string) => {
    setRows((prev) => ({
      ...prev,
      [empId]: { type: prev[empId]?.type ?? "refund", amount: prev[empId]?.amount ?? "", [field]: value },
    }));
  };

  const handleBulkRegister = () => {
    const items = Object.entries(rows)
      .filter(([, v]) => v.amount && Number(v.amount) > 0)
      .map(([empId, v]) => ({
        employeeId: Number(empId),
        adjustmentType: v.type,
        amount: Number(v.amount),
        targetYearMonth: targetMonth,
      }));
    if (items.length === 0) return toast.error("金額を入力してください");
    bulkAdd.mutate({ items });
  };

  const empList = (employees.data ?? []) as Employee[];

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        年末調整の過不足額を入力し、指定月の給与明細に一括反映します。
      </p>
      <div className="flex gap-3 flex-wrap">
        <div className="space-y-1">
          <Label className="text-xs">対象年</Label>
          <Select value={targetYear} onValueChange={(v) => { setTargetYear(v); setTargetMonth(`${v}-12`); }}>
            <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
            <SelectContent>
              {[currentYear - 1, currentYear, currentYear + 1].map((y) => (
                <SelectItem key={y} value={String(y)}>{y}年</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">給与への反映月</Label>
          <Input type="month" value={targetMonth} onChange={(e) => setTargetMonth(e.target.value)} className="w-36" />
        </div>
      </div>

      {employees.isLoading ? (
        <div className="text-center py-8 text-muted-foreground text-sm">読み込み中...</div>
      ) : empList.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground text-sm">従業員が登録されていません</div>
      ) : (
        <div className="space-y-2">
          {empList.map((emp) => {
            const row = rows[emp.id];
            return (
              <Card key={emp.id}>
                <CardContent className="p-3">
                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">{emp.name}</p>
                      <p className="text-xs text-muted-foreground">{emp.employeeCode}</p>
                    </div>
                    <Select value={row?.type ?? "refund"} onValueChange={(v) => handleRowChange(emp.id, "type", v)}>
                      <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="refund">還付（返金）</SelectItem>
                        <SelectItem value="surcharge">追徴（追加）</SelectItem>
                      </SelectContent>
                    </Select>
                    <div className="flex items-center gap-1">
                      <span className="text-sm text-muted-foreground">¥</span>
                      <Input type="number" className="w-28" placeholder="0"
                        value={row?.amount ?? ""}
                        onChange={(e) => handleRowChange(emp.id, "amount", e.target.value)} />
                    </div>
                    {row?.amount && Number(row.amount) > 0 && (
                      <Badge variant={row.type === "refund" ? "default" : "destructive"} className="shrink-0">
                        {row.type === "refund" ? "還付" : "追徴"} ¥{Number(row.amount).toLocaleString()}
                      </Badge>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Button className="w-full" onClick={handleBulkRegister}
        disabled={bulkAdd.isPending || Object.values(rows).every((r) => !r.amount || Number(r.amount) === 0)}>
        {bulkAdd.isPending ? "登録中..." : `${targetMonth} の給与に年末調整を一括登録`}
      </Button>
      <p className="text-xs text-muted-foreground text-center">
        登録後は「還付・追彴」タブで内容を確認・削除できます。
      </p>
    </div>
  );
}

// ─── メインページ ─────────────────────────────────────────────────────────────
export default function WageSettingsPage() {
  const { user } = useAuth();
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | null>(null);

  const isAuthorized = user?.role === "admin" || user?.role === "accounting";

  if (!isAuthorized) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-muted-foreground">管理者または経理権限が必要です</p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto p-4 pb-24 space-y-4">
      <div>
        <h1 className="text-xl font-bold">給与設定</h1>
        <p className="text-sm text-muted-foreground">時給・交通費・源泉徴収・還付追徴・年末調整の管理</p>
      </div>
      <Tabs defaultValue="yearend">
        <TabsList className="w-full flex-wrap h-auto gap-1">
          <TabsTrigger value="wage" className="flex-1 min-w-[4rem]">時給履歴</TabsTrigger>
          <TabsTrigger value="transport" className="flex-1 min-w-[4rem]">交通費</TabsTrigger>
          <TabsTrigger value="tax" className="flex-1 min-w-[4rem]">源泉徴収</TabsTrigger>
          <TabsTrigger value="residenttax" className="flex-1 min-w-[4rem]">市県民税</TabsTrigger>
          <TabsTrigger value="empinsurance" className="flex-1 min-w-[4rem]">雇用保険</TabsTrigger>
          <TabsTrigger value="socialinsurance" className="flex-1 min-w-[4rem]">社会保険</TabsTrigger>
          <TabsTrigger value="adjustments" className="flex-1 min-w-[4rem]">還付・追彴</TabsTrigger>
          <TabsTrigger value="yearend" className="flex-1 min-w-[4rem]">年末調整</TabsTrigger>
        </TabsList>
        <TabsContent value="wage" className="mt-4">
          <EmployeeSelector selectedId={selectedEmployeeId} onSelect={setSelectedEmployeeId} />
          {selectedEmployeeId ? <WageHistoryTab employeeId={selectedEmployeeId} /> : <div className="text-center py-8 text-muted-foreground text-sm">従業員を選択してください</div>}
        </TabsContent>
        <TabsContent value="transport" className="mt-4">
          <EmployeeSelector selectedId={selectedEmployeeId} onSelect={setSelectedEmployeeId} />
          {selectedEmployeeId ? <TransportationTab employeeId={selectedEmployeeId} /> : <div className="text-center py-8 text-muted-foreground text-sm">従業員を選択してください</div>}
        </TabsContent>
        <TabsContent value="tax" className="mt-4">
          <EmployeeSelector selectedId={selectedEmployeeId} onSelect={setSelectedEmployeeId} />
          {selectedEmployeeId ? <WithholdingTaxTab employeeId={selectedEmployeeId} /> : <div className="text-center py-8 text-muted-foreground text-sm">従業員を選択してください</div>}
        </TabsContent>
        <TabsContent value="residenttax" className="mt-4">
          <EmployeeSelector selectedId={selectedEmployeeId} onSelect={setSelectedEmployeeId} />
          {selectedEmployeeId ? <ResidentTaxTab employeeId={selectedEmployeeId} /> : <div className="text-center py-8 text-muted-foreground text-sm">従業員を選択してください</div>}
        </TabsContent>
        <TabsContent value="empinsurance" className="mt-4">
          <EmployeeSelector selectedId={selectedEmployeeId} onSelect={setSelectedEmployeeId} />
          {selectedEmployeeId ? <EmploymentInsuranceTab employeeId={selectedEmployeeId} /> : <div className="text-center py-8 text-muted-foreground text-sm">従業員を選択してください</div>}
        </TabsContent>
        <TabsContent value="socialinsurance" className="mt-4">
          <EmployeeSelector selectedId={selectedEmployeeId} onSelect={setSelectedEmployeeId} />
          {selectedEmployeeId ? <SocialInsuranceTab employeeId={selectedEmployeeId} /> : <div className="text-center py-8 text-muted-foreground text-sm">従業員を選択してください</div>}
        </TabsContent>
        <TabsContent value="adjustments" className="mt-4">
          <EmployeeSelector selectedId={selectedEmployeeId} onSelect={setSelectedEmployeeId} />
          {selectedEmployeeId ? <AdjustmentsTab employeeId={selectedEmployeeId} /> : <div className="text-center py-8 text-muted-foreground text-sm">従業員を選択してください</div>}
        </TabsContent>
        <TabsContent value="yearend" className="mt-4">
          <YearEndAdjustmentTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
