import { useState, useMemo } from "react";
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
import { Calendar, Plus, Check, X, Edit2, Trash2, Clock, CalendarDays } from "lucide-react";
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

      <Tabs defaultValue="requests">
        <TabsList className="w-full">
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
    </div>
  );
}
