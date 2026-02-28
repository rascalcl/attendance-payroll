import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { toast } from "sonner";
import { Pencil, Trash2, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

// UTC の Date を JST（UTC+9）に変換して各フィールドを返す（toLocaleString 非依存）
function toJSTFields(d: Date) {
  const offsetMs = 9 * 60 * 60 * 1000;
  const jstMs = d.getTime() + offsetMs;
  const jst = new Date(jstMs);
  return {
    year: jst.getUTCFullYear(),
    month: jst.getUTCMonth() + 1,
    day: jst.getUTCDate(),
    hours: jst.getUTCHours(),
    minutes: jst.getUTCMinutes(),
  };
}

// 一覧表示用: "MM/DD HH:mm"
function formatDateTime(d: Date | null | undefined) {
  if (!d) return "-";
  const j = toJSTFields(new Date(d));
  return `${String(j.month).padStart(2, "0")}/${String(j.day).padStart(2, "0")} ${String(j.hours).padStart(2, "0")}:${String(j.minutes).padStart(2, "0")}`;
}

// 編集フォーム用: "YYYY-MM-DDTHH:mm"
function toJSTInputValue(d: Date | null | undefined): string {
  if (!d) return "";
  const j = toJSTFields(new Date(d));
  return `${j.year}-${String(j.month).padStart(2, "0")}-${String(j.day).padStart(2, "0")}T${String(j.hours).padStart(2, "0")}:${String(j.minutes).padStart(2, "0")}`;
}

// JST の datetime-local 文字列を UTC Date に変換
function fromJSTInputValue(s: string): Date | undefined {
  if (!s) return undefined;
  return new Date(s + ":00+09:00");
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

export default function AttendanceRecordsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const isAdminOrAccounting = isAdmin || user?.role === "accounting";

  const now = new Date();
  const defaultYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [yearMonth, setYearMonth] = useState(defaultYM);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | undefined>();
  const [editRecord, setEditRecord] = useState<any | null>(null);
  const [editForm, setEditForm] = useState<any>({});
  const [expandedEmployee, setExpandedEmployee] = useState<number | null>(null);

  const employees = trpc.employees.list.useQuery();
  const records = trpc.attendance.list.useQuery({ employeeId: selectedEmployeeId, yearMonth });
  const counts = trpc.attendance.countByEmployee.useQuery();
  const utils = trpc.useUtils();

  const updateMutation = trpc.attendance.update.useMutation({
    onSuccess: () => {
      toast.success("記録を更新しました");
      setEditRecord(null);
      utils.attendance.list.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const deleteMutation = trpc.attendance.delete.useMutation({
    onSuccess: () => {
      toast.success("記録を削除しました");
      utils.attendance.list.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const handleEdit = (record: any) => {
    setEditRecord(record);
    setEditForm({
      checkIn: toJSTInputValue(record.record.checkIn),
      checkOut: toJSTInputValue(record.record.checkOut),
      breakMinutes: record.record.breakMinutes ?? 60,
      note: record.record.note ?? "",
    });
  };

  const handleSave = () => {
    if (!editRecord) return;
    updateMutation.mutate({
      id: editRecord.record.id,
      checkIn: editForm.checkIn ? fromJSTInputValue(editForm.checkIn) : undefined,
      checkOut: editForm.checkOut ? fromJSTInputValue(editForm.checkOut) ?? null : null,
      breakMinutes: editForm.breakMinutes,
      note: editForm.note,
    });
  };

  const ymOptions = getYearMonthOptions();

  // 従業員ごとにグループ化
  const grouped = (records.data ?? []).reduce<Record<number, { employee: any; records: any[] }>>((acc, r) => {
    const empId = r.record.employeeId;
    if (!acc[empId]) acc[empId] = { employee: r.employee, records: [] };
    acc[empId].records.push(r);
    return acc;
  }, {});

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
            value={selectedEmployeeId ? String(selectedEmployeeId) : "all"}
            onValueChange={(v) => setSelectedEmployeeId(v === "all" ? undefined : Number(v))}
          >
            <SelectTrigger className="flex-1">
              <SelectValue placeholder="全員" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全員</SelectItem>
              {employees.data?.map((e) => (
                <SelectItem key={e.id} value={String(e.id)}>{e.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* 記録一覧 */}
      {records.isLoading ? (
        <div className="text-center py-8 text-muted-foreground text-sm">読み込み中...</div>
      ) : Object.keys(grouped).length === 0 ? (
        <div className="text-center py-8 text-muted-foreground text-sm">記録がありません</div>
      ) : (
        Object.entries(grouped).map(([empId, { employee, records: empRecords }]) => {
          const isExpanded = expandedEmployee === Number(empId);
          const count = counts.data?.find((c) => c.employeeId === Number(empId))?.count ?? empRecords.length;
          const totalWorkMin = empRecords.reduce((sum, r) => sum + (r.record.workMinutes ?? 0), 0);

          return (
            <div key={empId} className="bg-card rounded-xl border border-border overflow-hidden">
              {/* 従業員ヘッダー */}
              <button
                className="w-full flex items-center justify-between px-4 py-3 hover:bg-accent/50 transition-colors"
                onClick={() => setExpandedEmployee(isExpanded ? null : Number(empId))}
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-primary/10 rounded-full flex items-center justify-center">
                    <span className="text-xs font-bold text-primary">
                      {(employee?.name ?? "?")[0]}
                    </span>
                  </div>
                  <div className="text-left">
                    <p className="font-semibold text-foreground text-sm">{employee?.name ?? "不明"}</p>
                    <p className="text-xs text-muted-foreground">
                      {empRecords.length}件 / 合計 {formatMinutes(totalWorkMin)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="bg-primary text-primary-foreground text-xs font-bold px-2 py-0.5 rounded-full">
                    {empRecords.length}
                  </span>
                  <ChevronRight className={cn("w-4 h-4 text-muted-foreground transition-transform", isExpanded && "rotate-90")} />
                </div>
              </button>

              {/* 記録詳細 */}
              {isExpanded && (
                <div className="border-t border-border divide-y divide-border">
                  {empRecords.map((r) => (
                    <div key={r.record.id} className="px-4 py-3">
                      <div className="flex items-start justify-between">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded font-medium">出勤</span>
                            <span className="text-sm text-foreground">{formatDateTime(r.record.checkIn)}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs bg-orange-100 text-orange-700 px-2 py-0.5 rounded font-medium">退勤</span>
                            <span className="text-sm text-foreground">{formatDateTime(r.record.checkOut)}</span>
                          </div>
                          <div className="flex items-center gap-3 text-xs text-muted-foreground">
                            <span>休憩 {r.record.breakMinutes ?? 60}分</span>
                            <span>勤務 {formatMinutes(r.record.workMinutes)}</span>
                          </div>
                          {r.record.note && (
                            <p className="text-xs text-muted-foreground">{r.record.note}</p>
                          )}
                        </div>
                        {isAdmin && (
                          <div className="flex gap-1 ml-2">
                            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => handleEdit(r)}>
                              <Pencil className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-destructive hover:text-destructive"
                              onClick={() => {
                                if (confirm("この記録を削除しますか？")) {
                                  deleteMutation.mutate({ id: r.record.id });
                                }
                              }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })
      )}

      {/* 編集ダイアログ（管理者のみ） */}
      {isAdmin && (
        <Dialog open={!!editRecord} onOpenChange={(open) => !open && setEditRecord(null)}>
          <DialogContent className="max-w-sm mx-4">
            <DialogHeader>
              <DialogTitle>出退勤記録の編集</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>出勤日時</Label>
                <Input
                  type="datetime-local"
                  value={editForm.checkIn}
                  onChange={(e) => setEditForm({ ...editForm, checkIn: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>退勤日時</Label>
                <Input
                  type="datetime-local"
                  value={editForm.checkOut}
                  onChange={(e) => setEditForm({ ...editForm, checkOut: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <Label>休憩時間</Label>
                  <span className="text-sm font-bold text-primary">{editForm.breakMinutes}分</span>
                </div>
                <Slider
                  value={[editForm.breakMinutes ?? 60]}
                  min={0}
                  max={120}
                  step={5}
                  onValueChange={([v]) => setEditForm({ ...editForm, breakMinutes: v })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>備考</Label>
                <Input
                  value={editForm.note}
                  onChange={(e) => setEditForm({ ...editForm, note: e.target.value })}
                  placeholder="備考（任意）"
                />
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setEditRecord(null)}>キャンセル</Button>
              <Button onClick={handleSave} disabled={updateMutation.isPending}>
                {updateMutation.isPending ? "保存中..." : "保存"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
