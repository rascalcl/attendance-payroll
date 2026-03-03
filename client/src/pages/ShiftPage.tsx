import { useState, useMemo, useCallback } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Calendar, Plus, Check, X, Edit2, Trash2, Clock, CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { getYearMonthOptionsWithClosingDay } from "@/lib/utils";

// ─── 型 ────────────────────────────────────────────────────────────────────

type RequestType = "available" | "unavailable";
type RequestStatus = "pending" | "approved" | "rejected" | "modified";

const STATUS_LABEL: Record<RequestStatus, string> = {
  pending: "申請中",
  approved: "承認済",
  rejected: "却下",
  modified: "修正承認",
};

const STATUS_COLOR: Record<RequestStatus, string> = {
  pending: "bg-yellow-100 text-yellow-800",
  approved: "bg-green-100 text-green-800",
  rejected: "bg-red-100 text-red-800",
  modified: "bg-blue-100 text-blue-800",
};

const REQUEST_TYPE_LABEL: Record<RequestType, string> = {
  available: "出勤希望",
  unavailable: "休み希望",
};

// ─── ユーティリティ ────────────────────────────────────────────────────────

function formatDate(d: string | Date | null | undefined): string {
  if (!d) return "-";
  const date = typeof d === "string" ? new Date(d) : d;
  return `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, "0")}/${String(date.getDate()).padStart(2, "0")}`;
}

function toDateString(d: string | Date | null | undefined): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// ─── 申請フォームダイアログ ────────────────────────────────────────────────

interface RequestFormProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  employees?: { id: number; name: string; employeeCode: string }[];
  isAdmin: boolean;
}

function RequestFormDialog({ open, onClose, onSuccess, employees, isAdmin }: RequestFormProps) {
  const [form, setForm] = useState({
    employeeId: "",
    requestType: "available" as RequestType,
    targetDate: "",
    startTime: "",
    endTime: "",
    note: "",
  });

  const createMutation = trpc.shift.createRequest.useMutation({
    onSuccess: () => {
      toast.success("申請を送信しました");
      onSuccess();
      onClose();
      setForm({ employeeId: "", requestType: "available", targetDate: "", startTime: "", endTime: "", note: "" });
    },
    onError: (e) => toast.error(e.message),
  });

  const handleSubmit = () => {
    if (!form.targetDate) return toast.error("対象日を入力してください");
    if (form.requestType === "available" && (!form.startTime || !form.endTime)) {
      return toast.error("出勤希望の場合は開始・終了時刻を入力してください");
    }

    createMutation.mutate({
      employeeId: isAdmin && form.employeeId ? Number(form.employeeId) : undefined,
      requestType: form.requestType,
      targetDate: form.targetDate,
      startTime: form.startTime || undefined,
      endTime: form.endTime || undefined,
      note: form.note || undefined,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>シフト申請</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {isAdmin && employees && (
            <div>
              <Label>対象社員</Label>
              <Select value={form.employeeId} onValueChange={(v) => setForm({ ...form, employeeId: v })}>
                <SelectTrigger>
                  <SelectValue placeholder="社員を選択" />
                </SelectTrigger>
                <SelectContent>
                  {employees.map((e) => (
                    <SelectItem key={e.id} value={String(e.id)}>
                      {e.name}（{e.employeeCode}）
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div>
            <Label>申請タイプ</Label>
            <Select value={form.requestType} onValueChange={(v) => setForm({ ...form, requestType: v as RequestType })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="available">出勤希望（入れる日）</SelectItem>
                <SelectItem value="unavailable">休み希望（入れない日）</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>対象日</Label>
            <Input
              type="date"
              value={form.targetDate}
              onChange={(e) => setForm({ ...form, targetDate: e.target.value })}
            />
          </div>
          {form.requestType === "available" && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>開始時刻</Label>
                <Input
                  type="time"
                  value={form.startTime}
                  onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                />
              </div>
              <div>
                <Label>終了時刻</Label>
                <Input
                  type="time"
                  value={form.endTime}
                  onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                />
              </div>
            </div>
          )}
          <div>
            <Label>メモ（任意）</Label>
            <Textarea
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              placeholder="備考があれば入力してください"
              rows={2}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>キャンセル</Button>
          <Button onClick={handleSubmit} disabled={createMutation.isPending}>
            {createMutation.isPending ? "送信中..." : "申請する"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── 承認ダイアログ ────────────────────────────────────────────────────────

interface ReviewDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  request: {
    id: number;
    requestType: RequestType;
    targetDate: string | Date;
    startTime?: string | null;
    endTime?: string | null;
    employeeName?: string | null;
    note?: string | null;
  } | null;
}

function ReviewDialog({ open, onClose, onSuccess, request }: ReviewDialogProps) {
  const [form, setForm] = useState({
    action: "approve" as "approve" | "reject" | "modify",
    adminNote: "",
    modifiedStartTime: "",
    modifiedEndTime: "",
    createShiftOnApprove: true,
    breakMinutes: 60,
  });

  const reviewMutation = trpc.shift.reviewRequest.useMutation({
    onSuccess: () => {
      toast.success("処理が完了しました");
      onSuccess();
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });

  if (!request) return null;

  const handleSubmit = () => {
    reviewMutation.mutate({
      requestId: request.id,
      action: form.action,
      adminNote: form.adminNote || undefined,
      modifiedStartTime: form.action === "modify" ? form.modifiedStartTime || undefined : undefined,
      modifiedEndTime: form.action === "modify" ? form.modifiedEndTime || undefined : undefined,
      createShiftOnApprove: form.createShiftOnApprove,
      breakMinutes: form.breakMinutes,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>申請を処理する</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <div className="bg-muted rounded p-3 space-y-1">
            <div><span className="font-medium">社員：</span>{request.employeeName}</div>
            <div><span className="font-medium">種別：</span>{REQUEST_TYPE_LABEL[request.requestType]}</div>
            <div><span className="font-medium">日付：</span>{formatDate(request.targetDate)}</div>
            {request.startTime && <div><span className="font-medium">時刻：</span>{request.startTime} 〜 {request.endTime}</div>}
            {request.note && <div><span className="font-medium">メモ：</span>{request.note}</div>}
          </div>

          <div>
            <Label>処理</Label>
            <Select value={form.action} onValueChange={(v) => setForm({ ...form, action: v as typeof form.action })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="approve">承認</SelectItem>
                <SelectItem value="reject">却下</SelectItem>
                <SelectItem value="modify">修正して承認</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {form.action === "modify" && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>修正後 開始時刻</Label>
                <Input
                  type="time"
                  value={form.modifiedStartTime}
                  onChange={(e) => setForm({ ...form, modifiedStartTime: e.target.value })}
                />
              </div>
              <div>
                <Label>修正後 終了時刻</Label>
                <Input
                  type="time"
                  value={form.modifiedEndTime}
                  onChange={(e) => setForm({ ...form, modifiedEndTime: e.target.value })}
                />
              </div>
            </div>
          )}

          {(form.action === "approve" || form.action === "modify") && request.requestType === "available" && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="createShift"
                  checked={form.createShiftOnApprove}
                  onChange={(e) => setForm({ ...form, createShiftOnApprove: e.target.checked })}
                  className="w-4 h-4"
                />
                <Label htmlFor="createShift">確定シフトも同時に作成する</Label>
              </div>
              {form.createShiftOnApprove && (
                <div>
                  <Label>休憩時間（分）</Label>
                  <Input
                    type="number"
                    value={form.breakMinutes}
                    onChange={(e) => setForm({ ...form, breakMinutes: Number(e.target.value) })}
                    min={0}
                    max={480}
                  />
                </div>
              )}
            </div>
          )}

          <div>
            <Label>管理者コメント（任意）</Label>
            <Textarea
              value={form.adminNote}
              onChange={(e) => setForm({ ...form, adminNote: e.target.value })}
              rows={2}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>キャンセル</Button>
          <Button onClick={handleSubmit} disabled={reviewMutation.isPending}>
            {reviewMutation.isPending ? "処理中..." : "確定"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── 確定シフト作成ダイアログ ──────────────────────────────────────────────

interface CreateShiftDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  employees: { id: number; name: string; employeeCode: string }[];
}

function CreateShiftDialog({ open, onClose, onSuccess, employees }: CreateShiftDialogProps) {
  const [form, setForm] = useState({
    employeeId: "",
    shiftDate: "",
    startTime: "",
    endTime: "",
    breakMinutes: 60,
    note: "",
  });

  const createMutation = trpc.shift.createShift.useMutation({
    onSuccess: () => {
      toast.success("確定シフトを作成しました");
      onSuccess();
      onClose();
      setForm({ employeeId: "", shiftDate: "", startTime: "", endTime: "", breakMinutes: 60, note: "" });
    },
    onError: (e) => toast.error(e.message),
  });

  const handleSubmit = () => {
    if (!form.employeeId) return toast.error("社員を選択してください");
    if (!form.shiftDate) return toast.error("日付を入力してください");
    if (!form.startTime || !form.endTime) return toast.error("開始・終了時刻を入力してください");

    createMutation.mutate({
      employeeId: Number(form.employeeId),
      shiftDate: form.shiftDate,
      startTime: form.startTime,
      endTime: form.endTime,
      breakMinutes: form.breakMinutes,
      note: form.note || undefined,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>確定シフトを作成</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>社員</Label>
            <Select value={form.employeeId} onValueChange={(v) => setForm({ ...form, employeeId: v })}>
              <SelectTrigger>
                <SelectValue placeholder="社員を選択" />
              </SelectTrigger>
              <SelectContent>
                {employees.map((e) => (
                  <SelectItem key={e.id} value={String(e.id)}>
                    {e.name}（{e.employeeCode}）
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>日付</Label>
            <Input type="date" value={form.shiftDate} onChange={(e) => setForm({ ...form, shiftDate: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>開始時刻</Label>
              <Input type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
            </div>
            <div>
              <Label>終了時刻</Label>
              <Input type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
            </div>
          </div>
          <div>
            <Label>休憩時間（分）</Label>
            <Input
              type="number"
              value={form.breakMinutes}
              onChange={(e) => setForm({ ...form, breakMinutes: Number(e.target.value) })}
              min={0}
            />
          </div>
          <div>
            <Label>メモ（任意）</Label>
            <Textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} rows={2} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>キャンセル</Button>
          <Button onClick={handleSubmit} disabled={createMutation.isPending}>
            {createMutation.isPending ? "作成中..." : "作成"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── カレンダービュー ──────────────────────────────────────────────────────

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

interface CalendarViewProps {
  yearMonth: string; // "YYYY-MM"
  requests: Array<{
    id: number;
    targetDate: string | Date;
    requestType: string;
    status: string;
    startTime?: string | null;
    endTime?: string | null;
    employeeName?: string | null;
  }>;
  shifts: Array<{
    id: number;
    shiftDate: string | Date;
    startTime: string;
    endTime: string;
    breakMinutes: number;
    employeeName?: string | null;
    sourceRequestId?: number | null;
  }>;
  isAdmin: boolean;
  onDayClick?: (date: string) => void;
}

function CalendarView({ yearMonth, requests, shifts, isAdmin, onDayClick }: CalendarViewProps) {
  const [year, month] = yearMonth.split("-").map(Number);

  // 月の日付配列を生成
  const days = useMemo(() => {
    const firstDay = new Date(year, month - 1, 1);
    const lastDay = new Date(year, month, 0);
    const startDow = firstDay.getDay(); // 0=日
    const totalDays = lastDay.getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < startDow; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) cells.push(d);
    // 6行に展開するためのパディング
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [year, month]);

  // 日付別にデータをインデックス
  const requestMap = useMemo(() => {
    const m = new Map<string, typeof requests>();
    for (const r of requests) {
      const key = toDateString(r.targetDate);
      if (!m.has(key)) m.set(key, []);
      m.get(key)!.push(r);
    }
    return m;
  }, [requests]);

  const shiftMap = useMemo(() => {
    const m = new Map<string, typeof shifts>();
    for (const s of shifts) {
      const key = toDateString(s.shiftDate);
      if (!m.has(key)) m.set(key, []);
      m.get(key)!.push(s);
    }
    return m;
  }, [shifts]);

  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  return (
    <div className="space-y-2">
      {/* 曜日ヘッダー */}
      <div className="grid grid-cols-7 text-center">
        {WEEKDAYS.map((d, i) => (
          <div
            key={d}
            className={`text-xs font-semibold py-1 ${
              i === 0 ? "text-red-500" : i === 6 ? "text-blue-500" : "text-muted-foreground"
            }`}
          >
            {d}
          </div>
        ))}
      </div>

      {/* 日付グリッド */}
      <div className="grid grid-cols-7 gap-0.5">
        {days.map((day, idx) => {
          if (!day) return <div key={idx} className="aspect-square" />;
          const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const dayReqs = requestMap.get(dateStr) ?? [];
          const dayShifts = shiftMap.get(dateStr) ?? [];
          const isToday = dateStr === todayStr;
          const dow = new Date(dateStr + "T00:00:00").getDay();
          const isSun = dow === 0;
          const isSat = dow === 6;
          const hasPending = dayReqs.some((r) => r.status === "pending");
          const hasShift = dayShifts.length > 0;
          const hasAvailable = dayReqs.some((r) => r.requestType === "available");
          const hasUnavailable = dayReqs.some((r) => r.requestType === "unavailable");

          return (
            <button
              key={dateStr}
              onClick={() => onDayClick?.(dateStr)}
              className={`
                relative flex flex-col items-center rounded-lg p-1 min-h-[52px] text-left w-full
                transition-colors hover:bg-muted/60
                ${isToday ? "ring-2 ring-primary bg-primary/5" : ""}
              `}
            >
              {/* 日付番号 */}
              <span className={`text-xs font-semibold leading-tight ${
                isToday ? "text-primary" : isSun ? "text-red-500" : isSat ? "text-blue-500" : "text-foreground"
              }`}>
                {day}
              </span>

              {/* 確定シフトバッジ */}
              {hasShift && (
                <div className="w-full mt-0.5 space-y-0.5">
                  {dayShifts.slice(0, isAdmin ? 3 : 1).map((s) => (
                    <div
                      key={s.id}
                      className="text-[9px] leading-tight bg-green-100 text-green-800 rounded px-0.5 truncate"
                    >
                      {isAdmin && s.employeeName
                        ? s.employeeName.split(" ")[0]
                        : `${s.startTime}〜`}
                    </div>
                  ))}
                  {isAdmin && dayShifts.length > 3 && (
                    <div className="text-[9px] text-muted-foreground">+{dayShifts.length - 3}</div>
                  )}
                </div>
              )}

              {/* 申請インジケーター */}
              {!hasShift && (hasAvailable || hasUnavailable) && (
                <div className="flex gap-0.5 mt-0.5">
                  {hasAvailable && (
                    <div className="w-1.5 h-1.5 rounded-full bg-blue-400" title="出勤希望" />
                  )}
                  {hasUnavailable && (
                    <div className="w-1.5 h-1.5 rounded-full bg-orange-400" title="休み希望" />
                  )}
                </div>
              )}

              {/* 未処理申請インジケーター */}
              {hasPending && (
                <div className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-yellow-500" />
              )}
            </button>
          );
        })}
      </div>

      {/* 凡例 */}
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground pt-1">
        <span className="flex items-center gap-1">
          <span className="inline-block w-2.5 h-2.5 rounded bg-green-100 border border-green-300" />
          確定シフト
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-blue-400" />
          出勤希望
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-orange-400" />
          休み希望
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-yellow-500" />
          未処理申請
        </span>
      </div>
    </div>
  );
}

// ─── 日別詳細ダイアログ ──────────────────────────────────────────────────────

interface DayDetailDialogProps {
  open: boolean;
  date: string | null;
  onClose: () => void;
  requests: Array<{
    id: number;
    targetDate: string | Date;
    requestType: string;
    status: string;
    startTime?: string | null;
    endTime?: string | null;
    employeeName?: string | null;
    note?: string | null;
    adminNote?: string | null;
  }>;
  shifts: Array<{
    id: number;
    shiftDate: string | Date;
    startTime: string;
    endTime: string;
    breakMinutes: number;
    employeeName?: string | null;
    sourceRequestId?: number | null;
    note?: string | null;
  }>;
  isAdmin: boolean;
  onReview?: (req: { id: number; requestType: RequestType; targetDate: string | Date; startTime?: string | null; endTime?: string | null; employeeName?: string | null; note?: string | null }) => void;
  onDeleteRequest?: (id: number) => void;
  onDeleteShift?: (id: number) => void;
  onCreateShift?: () => void;
}

function DayDetailDialog({
  open, date, onClose, requests, shifts, isAdmin, onReview, onDeleteRequest, onDeleteShift, onCreateShift
}: DayDetailDialogProps) {
  if (!date) return null;
  const dow = new Date(date + "T00:00:00").getDay();
  const dayLabel = `${date.replace(/-/g, "/")}\uff08${WEEKDAYS[dow]}\uff09`;

  const dayReqs = requests.filter((r) => toDateString(r.targetDate) === date);
  const dayShifts = shifts.filter((s) => toDateString(s.shiftDate) === date);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-base">{dayLabel}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* 確定シフト */}
          <div>
            <div className="text-xs font-semibold text-muted-foreground mb-2">確定シフト</div>
            {dayShifts.length === 0 ? (
              <p className="text-xs text-muted-foreground">確定シフトなし</p>
            ) : (
              <div className="space-y-2">
                {dayShifts.map((s) => (
                  <div key={s.id} className="flex items-center justify-between bg-green-50 rounded-lg p-2">
                    <div>
                      {isAdmin && s.employeeName && (
                        <div className="text-xs font-medium">{s.employeeName}</div>
                      )}
                      <div className="text-sm">{s.startTime} 〜 {s.endTime}</div>
                      <div className="text-xs text-muted-foreground">休憩{s.breakMinutes}分</div>
                      {s.note && <div className="text-xs text-muted-foreground">📝 {s.note}</div>}
                    </div>
                    {isAdmin && (
                      <Button
                        size="sm" variant="ghost"
                        className="h-7 px-2 text-destructive hover:text-destructive"
                        onClick={() => { if (confirm("このシフトを削除しますか？")) onDeleteShift?.(s.id); }}
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {isAdmin && (
              <Button size="sm" variant="outline" className="mt-2 w-full" onClick={onCreateShift}>
                <Plus className="w-3 h-3 mr-1" />
                シフトを追加
              </Button>
            )}
          </div>

          {/* 申請 */}
          {dayReqs.length > 0 && (
            <div>
              <div className="text-xs font-semibold text-muted-foreground mb-2">シフト申請</div>
              <div className="space-y-2">
                {dayReqs.map((req) => (
                  <div key={req.id} className="flex items-start justify-between bg-muted/40 rounded-lg p-2">
                    <div className="flex-1 min-w-0">
                      {isAdmin && req.employeeName && (
                        <div className="text-xs font-medium">{req.employeeName}</div>
                      )}
                      <div className="flex gap-1 flex-wrap mt-0.5">
                        <span className={`text-xs px-1.5 py-0.5 rounded-full ${
                          req.requestType === "available" ? "bg-blue-100 text-blue-800" : "bg-orange-100 text-orange-800"
                        }`}>
                          {REQUEST_TYPE_LABEL[req.requestType as RequestType]}
                        </span>
                        <span className={`text-xs px-1.5 py-0.5 rounded-full ${STATUS_COLOR[req.status as RequestStatus]}`}>
                          {STATUS_LABEL[req.status as RequestStatus]}
                        </span>
                      </div>
                      {req.startTime && (
                        <div className="text-xs text-muted-foreground mt-0.5">{req.startTime} 〜 {req.endTime}</div>
                      )}
                      {req.note && <div className="text-xs text-muted-foreground">📝 {req.note}</div>}
                      {req.adminNote && <div className="text-xs text-blue-600">💬 {req.adminNote}</div>}
                    </div>
                    <div className="flex gap-1 shrink-0 ml-2">
                      {isAdmin && req.status === "pending" && (
                        <Button size="sm" variant="outline" className="h-7 px-2"
                          onClick={() => onReview?.({
                            id: req.id,
                            requestType: req.requestType as RequestType,
                            targetDate: req.targetDate,
                            startTime: req.startTime,
                            endTime: req.endTime,
                            employeeName: req.employeeName,
                            note: req.note,
                          })}
                        >
                          <Edit2 className="w-3 h-3" />
                        </Button>
                      )}
                      {(isAdmin || req.status === "pending") && (
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-destructive hover:text-destructive"
                          onClick={() => { if (confirm("この申請を削除しますか？")) onDeleteRequest?.(req.id); }}
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>閉じる</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── メインページ ──────────────────────────────────────────────────────────

export default function ShiftPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const ymOptions = useMemo(() => getYearMonthOptionsWithClosingDay(25, 36), []);
  const [selectedYM, setSelectedYM] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });

  const [showRequestForm, setShowRequestForm] = useState(false);
  const [showCreateShift, setShowCreateShift] = useState(false);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [reviewTarget, setReviewTarget] = useState<{
    id: number;
    requestType: RequestType;
    targetDate: string | Date;
    startTime?: string | null;
    endTime?: string | null;
    employeeName?: string | null;
    note?: string | null;
  } | null>(null);

  const utils = trpc.useUtils();

  // 社員一覧（管理者用）
  const { data: employees = [] } = trpc.employees.list.useQuery(undefined, {
    enabled: isAdmin,
  });

  // 申請一覧
  const { data: requests = [], isLoading: requestsLoading } = trpc.shift.listRequests.useQuery({
    yearMonth: selectedYM,
  });

  // 確定シフト一覧
  const { data: confirmedShifts = [], isLoading: shiftsLoading } = trpc.shift.listShifts.useQuery({
    yearMonth: selectedYM,
  });

  const deleteRequestMutation = trpc.shift.deleteRequest.useMutation({
    onSuccess: () => {
      toast.success("申請を削除しました");
      utils.shift.listRequests.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const deleteShiftMutation = trpc.shift.deleteShift.useMutation({
    onSuccess: () => {
      toast.success("シフトを削除しました");
      utils.shift.listShifts.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const handleRefresh = () => {
    utils.shift.listRequests.invalidate();
    utils.shift.listShifts.invalidate();
  };

  const handleDayClick = useCallback((date: string) => {
    setSelectedDay(date);
  }, []);

  const handleDayDetailClose = useCallback(() => {
    setSelectedDay(null);
  }, []);

  // 申請を日付でグループ化
  const requestsByDate = useMemo(() => {
    const map = new Map<string, typeof requests>();
    for (const r of requests) {
      const key = toDateString(r.targetDate);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [requests]);

  // 確定シフトを日付でグループ化
  const shiftsByDate = useMemo(() => {
    const map = new Map<string, typeof confirmedShifts>();
    for (const s of confirmedShifts) {
      const key = toDateString(s.shiftDate);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [confirmedShifts]);

  const pendingCount = requests.filter((r) => r.status === "pending").length;

  return (
    <div className="p-4 max-w-2xl mx-auto space-y-4">
      {/* ヘッダー */}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold flex items-center gap-2">
          <CalendarDays className="w-5 h-5 text-primary" />
          シフト管理
        </h1>
        <div className="flex gap-2">
          <Select value={selectedYM} onValueChange={setSelectedYM}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ymOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" onClick={() => setShowRequestForm(true)}>
            <Plus className="w-4 h-4 mr-1" />
            申請
          </Button>
          {isAdmin && (
            <Button size="sm" variant="outline" onClick={() => setShowCreateShift(true)}>
              <Calendar className="w-4 h-4 mr-1" />
              直接作成
            </Button>
          )}
        </div>
      </div>

      <Tabs defaultValue="calendar">
        <TabsList className="w-full">
          <TabsTrigger value="calendar" className="flex-1">
            カレンダー
          </TabsTrigger>
          <TabsTrigger value="requests" className="flex-1">
            申請一覧
            {pendingCount > 0 && (
              <span className="ml-2 bg-yellow-500 text-white text-xs rounded-full px-1.5 py-0.5">
                {pendingCount}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="shifts" className="flex-1">
            確定シフト
          </TabsTrigger>
        </TabsList>

        {/* カレンダータブ */}
        <TabsContent value="calendar" className="mt-3">
          {requestsLoading || shiftsLoading ? (
            <div className="text-center text-muted-foreground py-8">読み込み中...</div>
          ) : (
            <CalendarView
              yearMonth={selectedYM}
              requests={requests}
              shifts={confirmedShifts}
              isAdmin={isAdmin}
              onDayClick={handleDayClick}
            />
          )}
        </TabsContent>

        {/* 申請一覧タブ */}
        <TabsContent value="requests" className="space-y-3 mt-3">
          {requestsLoading ? (
            <div className="text-center text-muted-foreground py-8">読み込み中...</div>
          ) : requestsByDate.length === 0 ? (
            <div className="text-center text-muted-foreground py-8">
              <Calendar className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p>申請がありません</p>
              <Button size="sm" variant="outline" className="mt-3" onClick={() => setShowRequestForm(true)}>
                <Plus className="w-4 h-4 mr-1" />
                申請する
              </Button>
            </div>
          ) : (
            requestsByDate.map(([date, reqs]) => (
              <div key={date}>
                <div className="text-xs font-semibold text-muted-foreground mb-1 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {formatDate(date)}（{["日", "月", "火", "水", "木", "金", "土"][new Date(date + "T00:00:00").getDay()]}）
                </div>
                <div className="space-y-2">
                  {reqs.map((req) => (
                    <Card key={req.id} className="shadow-none border">
                      <CardContent className="p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              {isAdmin && (
                                <span className="font-medium text-sm">{req.employeeName}</span>
                              )}
                              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                                req.requestType === "available"
                                  ? "bg-blue-100 text-blue-800"
                                  : "bg-orange-100 text-orange-800"
                              }`}>
                                {REQUEST_TYPE_LABEL[req.requestType as RequestType]}
                              </span>
                              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLOR[req.status as RequestStatus]}`}>
                                {STATUS_LABEL[req.status as RequestStatus]}
                              </span>
                            </div>
                            {req.startTime && (
                              <div className="text-sm text-muted-foreground mt-0.5">
                                {req.startTime} 〜 {req.endTime}
                              </div>
                            )}
                            {req.note && (
                              <div className="text-xs text-muted-foreground mt-0.5 truncate">
                                📝 {req.note}
                              </div>
                            )}
                            {req.adminNote && (
                              <div className="text-xs text-blue-600 mt-0.5">
                                💬 {req.adminNote}
                              </div>
                            )}
                          </div>
                          <div className="flex gap-1 shrink-0">
                            {isAdmin && req.status === "pending" && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2"
                                onClick={() => setReviewTarget({
                                  id: req.id,
                                  requestType: req.requestType as RequestType,
                                  targetDate: req.targetDate,
                                  startTime: req.startTime,
                                  endTime: req.endTime,
                                  employeeName: req.employeeName,
                                  note: req.note,
                                })}
                              >
                                <Edit2 className="w-3 h-3 mr-1" />
                                処理
                              </Button>
                            )}
                            {(isAdmin || req.status === "pending") && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-destructive hover:text-destructive"
                                onClick={() => {
                                  if (confirm("この申請を削除しますか？")) {
                                    deleteRequestMutation.mutate({ requestId: req.id });
                                  }
                                }}
                              >
                                <Trash2 className="w-3 h-3" />
                              </Button>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            ))
          )}
        </TabsContent>

        {/* 確定シフトタブ */}
        <TabsContent value="shifts" className="space-y-3 mt-3">
          {shiftsLoading ? (
            <div className="text-center text-muted-foreground py-8">読み込み中...</div>
          ) : shiftsByDate.length === 0 ? (
            <div className="text-center text-muted-foreground py-8">
              <CalendarDays className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p>確定シフトがありません</p>
              {isAdmin && (
                <Button size="sm" variant="outline" className="mt-3" onClick={() => setShowCreateShift(true)}>
                  <Plus className="w-4 h-4 mr-1" />
                  直接作成
                </Button>
              )}
            </div>
          ) : (
            shiftsByDate.map(([date, dayShifts]) => (
              <div key={date}>
                <div className="text-xs font-semibold text-muted-foreground mb-1 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {formatDate(date)}（{["日", "月", "火", "水", "木", "金", "土"][new Date(date + "T00:00:00").getDay()]}）
                </div>
                <div className="space-y-2">
                  {dayShifts.map((s) => (
                    <Card key={s.id} className="shadow-none border">
                      <CardContent className="p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              {isAdmin && (
                                <span className="font-medium text-sm">{s.employeeName}</span>
                              )}
                              <span className="text-sm text-muted-foreground">
                                {s.startTime} 〜 {s.endTime}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                休憩{s.breakMinutes}分
                              </span>
                              {s.sourceRequestId && (
                                <span className="text-xs bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full">
                                  申請から作成
                                </span>
                              )}
                            </div>
                            {s.note && (
                              <div className="text-xs text-muted-foreground mt-0.5 truncate">
                                📝 {s.note}
                              </div>
                            )}
                          </div>
                          {isAdmin && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-destructive hover:text-destructive shrink-0"
                              onClick={() => {
                                if (confirm("このシフトを削除しますか？")) {
                                  deleteShiftMutation.mutate({ shiftId: s.id });
                                }
                              }}
                            >
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            ))
          )}
        </TabsContent>
      </Tabs>

      {/* ダイアログ */}
      <RequestFormDialog
        open={showRequestForm}
        onClose={() => setShowRequestForm(false)}
        onSuccess={handleRefresh}
        employees={employees.map((e: { id: number; name: string; employeeCode: string | null }) => ({ id: e.id, name: e.name, employeeCode: e.employeeCode ?? "" }))}
        isAdmin={isAdmin}
      />

      {isAdmin && (
        <CreateShiftDialog
          open={showCreateShift}
          onClose={() => setShowCreateShift(false)}
          onSuccess={handleRefresh}
          employees={employees.map((e: { id: number; name: string; employeeCode: string | null }) => ({ id: e.id, name: e.name, employeeCode: e.employeeCode ?? "" }))}
        />
      )}

      <ReviewDialog
        open={!!reviewTarget}
        onClose={() => setReviewTarget(null)}
        onSuccess={handleRefresh}
        request={reviewTarget}
      />

      <DayDetailDialog
        open={!!selectedDay}
        date={selectedDay}
        onClose={handleDayDetailClose}
        requests={requests}
        shifts={confirmedShifts}
        isAdmin={isAdmin}
        onReview={(req) => {
          setReviewTarget(req);
          setSelectedDay(null);
        }}
        onDeleteRequest={(id) => {
          deleteRequestMutation.mutate({ requestId: id });
          setSelectedDay(null);
        }}
        onDeleteShift={(id) => {
          deleteShiftMutation.mutate({ shiftId: id });
          setSelectedDay(null);
        }}
        onCreateShift={() => {
          setShowCreateShift(true);
          setSelectedDay(null);
        }}
      />
    </div>
  );
}
