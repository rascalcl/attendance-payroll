import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, QrCode, ChevronRight, Users, Shield, Link2, Unlink, UserX } from "lucide-react";
import QRCode from "qrcode";

interface EmployeeForm {
  employeeCode: string;
  name: string;
  email: string;
  phone: string;
  birthDate: string;
  hireDate: string;
  terminationDate: string;
  department: string;
  position: string;
  wageType: "hourly" | "monthly";
  hourlyWage: number;
  overtimeWageRate: number;
  transportationFee: number;
  transportationDailyAmount: number;
  transportationCalcType: "daily" | "monthly";
  dependents: number;
  incomeTax: number;
  residentTax: number;
  employmentInsurance: number;
  healthInsurance: number;
  pensionInsurance: number;
  adjustmentAmount: number;
  yearEndAdjustment: number;
}

const defaultForm: EmployeeForm = {
  employeeCode: "",
  name: "",
  email: "",
  phone: "",
  birthDate: "",
  hireDate: "",
  terminationDate: "",
  department: "",
  position: "",
  wageType: "hourly",
  hourlyWage: 1000,
  overtimeWageRate: 1.25,
  transportationFee: 0,
  transportationDailyAmount: 0,
  transportationCalcType: "daily",
  dependents: 0,
  incomeTax: 0,
  residentTax: 0,
  employmentInsurance: 0,
  healthInsurance: 0,
  pensionInsurance: 0,
  adjustmentAmount: 0,
  yearEndAdjustment: 0,
};

const ROLE_LABELS: Record<string, string> = {
  admin: "管理者",
  accounting: "経理",
  display: "表示用",
  employee: "従業員",
  user: "従業員",
};

const ROLE_COLORS: Record<string, string> = {
  admin: "bg-red-100 text-red-700",
  accounting: "bg-purple-100 text-purple-700",
  display: "bg-green-100 text-green-700",
  employee: "bg-blue-100 text-blue-700",
  user: "bg-blue-100 text-blue-700",
};

function QRCodeCanvas({ code }: { code: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvasRef.current) {
      QRCode.toCanvas(canvasRef.current, code, { width: 200, margin: 1 }).catch(console.error);
    }
  }, [code]);
  return <canvas ref={canvasRef} className="rounded-lg" />;
}

export default function EmployeesPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  // ─── 従業員タブ state ───────────────────────────────────────────────────────
  const [showForm, setShowForm] = useState(false);
  const [editEmployee, setEditEmployee] = useState<any | null>(null);
  const [form, setForm] = useState<EmployeeForm>(defaultForm);
  const [showQR, setShowQR] = useState<any | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  // ─── ユーザー管理タブ state ─────────────────────────────────────────────────
  const [editingUser, setEditingUser] = useState<any | null>(null);
  const [newRole, setNewRole] = useState<string>("");

  // ユーザー紐付け状態
  const [linkingEmployee, setLinkingEmployee] = useState<any | null>(null);
  const [linkUserId, setLinkUserId] = useState<string>("");

  const employees = trpc.employees.list.useQuery();
  const terminatedEmployees = trpc.employees.listTerminated.useQuery(undefined, { enabled: isAdmin });
  const usersList = trpc.users.list.useQuery(undefined, { enabled: isAdmin });
  const utils = trpc.useUtils();

  const createMutation = trpc.employees.create.useMutation({
    onSuccess: () => {
      toast.success("社員を追加しました");
      setShowForm(false);
      setForm(defaultForm);
      utils.employees.list.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const updateMutation = trpc.employees.update.useMutation({
    onSuccess: () => {
      toast.success("社員情報を更新しました");
      setEditEmployee(null);
      utils.employees.list.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const deleteMutation = trpc.employees.delete.useMutation({
    onSuccess: () => {
      toast.success("社員を削除しました");
      utils.employees.list.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const updateRoleMutation = trpc.users.updateRole.useMutation({
    onSuccess: () => {
      toast.success("ロールを変更しました。次回ログイン時に反映されます。");
      setEditingUser(null);
      utils.users.list.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const linkUserMutation = trpc.employees.update.useMutation({
    onSuccess: () => {
      toast.success("ユーザーを紐付けました");
      setLinkingEmployee(null);
      setLinkUserId("");
      utils.employees.list.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const handleLinkUser = () => {
    if (!linkingEmployee) return;
    linkUserMutation.mutate({
      id: linkingEmployee.id,
      userId: linkUserId === "none" ? null : Number(linkUserId),
    });
  };

  const handleEdit = (emp: any) => {
    setEditEmployee(emp);
    setForm({
      employeeCode: emp.employeeCode,
      name: emp.name,
      email: emp.email ?? "",
      phone: emp.phone ?? "",
      birthDate: emp.birthDate ? new Date(emp.birthDate).toISOString().split('T')[0] : "",
      hireDate: emp.hireDate ? new Date(emp.hireDate).toISOString().split('T')[0] : "",
      terminationDate: emp.terminationDate ? new Date(emp.terminationDate).toISOString().split('T')[0] : "",
      department: emp.department ?? "",
      position: emp.position ?? "",
      wageType: "hourly",
      hourlyWage: Number(emp.hourlyWage ?? 1000),
      overtimeWageRate: 1.25,
      transportationFee: Number(emp.transportationFee ?? 0),
      transportationDailyAmount: 0,
      transportationCalcType: "daily",
      dependents: 0,
      incomeTax: Number(emp.incomeTax ?? 0),
      residentTax: Number(emp.residentTax ?? 0),
      employmentInsurance: Number(emp.employmentInsurance ?? 0),
      healthInsurance: Number(emp.healthInsurance ?? 0),
      pensionInsurance: Number(emp.pensionInsurance ?? 0),
      adjustmentAmount: Number(emp.adjustmentAmount ?? 0),
      yearEndAdjustment: Number(emp.yearEndAdjustment ?? 0),
    });
  };

  const handleSave = () => {
    if (editEmployee) {
      updateMutation.mutate({ id: editEmployee.id, ...form });
    } else {
      createMutation.mutate(form);
    }
  };

  const handleRoleEdit = (u: any) => {
    setEditingUser(u);
    setNewRole(u.role ?? "employee");
  };

  const handleRoleSave = () => {
    if (!editingUser || !newRole) return;
    updateRoleMutation.mutate({ userId: editingUser.id, role: newRole as any });
  };

  const isOpen = showForm || !!editEmployee;
  const isSaving = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="px-4 py-4">
      {isAdmin ? (
        <Tabs defaultValue="employees">
          <TabsList className="w-full mb-4">
            <TabsTrigger value="employees" className="flex-1">
              <Users className="w-4 h-4 mr-1" />
              在職者
            </TabsTrigger>
            <TabsTrigger value="terminated" className="flex-1">
              <UserX className="w-4 h-4 mr-1" />
              退職者
            </TabsTrigger>
            <TabsTrigger value="users" className="flex-1">
              <Shield className="w-4 h-4 mr-1" />
              ユーザー
            </TabsTrigger>
          </TabsList>

          {/* ─── 社員一覧タブ ─────────────────────────────────────────────── */}
          <TabsContent value="employees" className="space-y-3">
            <Button className="w-full" onClick={() => { setShowForm(true); setForm(defaultForm); }}>
              <Plus className="w-4 h-4 mr-2" />
              社員を追加
            </Button>
            <EmployeeList
              employees={employees.data ?? []}
              isLoading={employees.isLoading}
              isAdmin={isAdmin}
              expandedId={expandedId}
              setExpandedId={setExpandedId}
              setShowQR={setShowQR}
              handleEdit={handleEdit}
              deleteMutation={deleteMutation}
              usersList={usersList.data ?? []}
              setLinkingEmployee={setLinkingEmployee}
              setLinkUserId={setLinkUserId}
            />
          </TabsContent>

          {/* ─── 退職者一覧タブ ─────────────────────────────────────────────────────── */}
          <TabsContent value="terminated" className="space-y-3">
            <p className="text-xs text-muted-foreground bg-muted rounded-lg p-3">
              退職日が設定された社員の一覧です。打刻データ・給与明細は引き続き参照できます。在職者一覧からは非表示になっています。
            </p>
            {terminatedEmployees.isLoading ? (
              <div className="text-center py-8 text-muted-foreground text-sm">読み込み中...</div>
            ) : (terminatedEmployees.data ?? []).length === 0 ? (
              <div className="text-center py-8 text-muted-foreground text-sm">退職者はいません</div>
            ) : (
              (terminatedEmployees.data ?? []).map((emp: any) => (
                <div key={emp.id} className="bg-card rounded-xl border border-border px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 bg-muted rounded-full flex items-center justify-center shrink-0">
                      <span className="text-sm font-bold text-muted-foreground">{emp.name[0]}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm text-foreground">{emp.name}</p>
                      <p className="text-xs text-muted-foreground">{emp.employeeCode} {emp.department ? `・ ${emp.department}` : ""}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full font-medium">退職</span>
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground pl-12">
                    {emp.hireDate && (
                      <span>雇用開始: {new Date(emp.hireDate).toLocaleDateString('ja-JP')}</span>
                    )}
                    {emp.terminationDate && (
                      <span>退職日: {new Date(emp.terminationDate).toLocaleDateString('ja-JP')}</span>
                    )}
                    {emp.position && <span>役職: {emp.position}</span>}
                    {emp.email && <span className="truncate col-span-2">{emp.email}</span>}
                  </div>
                  {isAdmin && (
                    <div className="mt-2 pl-12">
                      <Button size="sm" variant="outline" className="text-xs h-7"
                        onClick={() => handleEdit(emp)}>
                        <Pencil className="w-3 h-3 mr-1" />情報編集
                      </Button>
                    </div>
                  )}
                </div>
              ))
            )}
          </TabsContent>

          {/* ─── ユーザー管理タブ ─────────────────────────────────────────────────────── */}
          <TabsContent value="users" className="space-y-3">
            <p className="text-xs text-muted-foreground bg-muted rounded-lg p-3">
              ログインユーザーのロール（権限）を管理します。変更は次回ログイン時に反映されます。
            </p>
            {usersList.isLoading ? (
              <div className="text-center py-8 text-muted-foreground text-sm">読み込み中...</div>
            ) : (usersList.data ?? []).length === 0 ? (
              <div className="text-center py-8 text-muted-foreground text-sm">ユーザーが登録されていません</div>
            ) : (
              (usersList.data ?? []).map((u: any) => (
                <div key={u.id} className="bg-card rounded-xl border border-border px-4 py-3 flex items-center gap-3">
                  <div className="w-9 h-9 bg-primary/10 rounded-full flex items-center justify-center shrink-0">
                    <span className="text-sm font-bold text-primary">{(u.name ?? "?")[0]}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm text-foreground truncate">{u.name ?? "(名前なし)"}</p>
                    <p className="text-xs text-muted-foreground truncate">{u.email ?? u.openId}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ROLE_COLORS[u.role ?? "user"] ?? "bg-gray-100 text-gray-700"}`}>
                      {ROLE_LABELS[u.role ?? "user"] ?? u.role}
                    </span>
                    <Button size="sm" variant="outline" onClick={() => handleRoleEdit(u)}>
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </TabsContent>
        </Tabs>
      ) : (
        /* 管理者以外は社員一覧のみ（閲覧のみ） */
        <div className="space-y-3">
          <EmployeeList
            employees={employees.data ?? []}
            isLoading={employees.isLoading}
            isAdmin={false}
            expandedId={expandedId}
            setExpandedId={setExpandedId}
            setShowQR={setShowQR}
            handleEdit={handleEdit}
            deleteMutation={deleteMutation}
            usersList={[]}
            setLinkingEmployee={() => {}}
            setLinkUserId={() => {}}
          />
        </div>
      )}

      {/* QRコード表示ダイアログ */}
      <Dialog open={!!showQR} onOpenChange={(open) => !open && setShowQR(null)}>
        <DialogContent className="max-w-xs mx-4 text-center">
          <DialogHeader>
            <DialogTitle>{showQR?.name}</DialogTitle>
          </DialogHeader>
          <div className="flex justify-center py-2">
            {showQR && <QRCodeCanvas code={showQR.employeeCode} />}
          </div>
          <p className="text-xs text-muted-foreground">社員コード: {showQR?.employeeCode}</p>
          <p className="text-xs text-muted-foreground">このQRコードを打刻端末にかざして使用します</p>
        </DialogContent>
      </Dialog>

      {/* ユーザー紐付けダイアログ */}
      <Dialog open={!!linkingEmployee} onOpenChange={(open) => !open && setLinkingEmployee(null)}>
        <DialogContent className="max-w-xs mx-4">
          <DialogHeader>
            <DialogTitle>{linkingEmployee?.name} のユーザー紐付け</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-xs text-muted-foreground">
              ログインユーザーと紐付けることで、従業員が自分の打刻記録・給与明細を参照できるようになります。
            </p>
            <div className="space-y-2">
              <Label className="text-xs">紐付けるユーザー</Label>
              <Select value={linkUserId} onValueChange={setLinkUserId}>
                <SelectTrigger>
                  <SelectValue placeholder="ユーザーを選択" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">紐付けなし</SelectItem>
                  {(usersList.data ?? []).map((u: any) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {u.name ?? u.email ?? u.openId}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setLinkingEmployee(null)}>キャンセル</Button>
            <Button onClick={handleLinkUser} disabled={linkUserMutation.isPending || !linkUserId}>
              {linkUserMutation.isPending ? "保存中..." : "紐付ける"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 社員追加・編集ダイアログ */}
      <Dialog open={isOpen} onOpenChange={(open) => { if (!open) { setShowForm(false); setEditEmployee(null); } }}>
        <DialogContent className="max-w-sm mx-4 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editEmployee ? "社員情報の編集" : "社員の追加"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">社員コード *</Label>
                <Input value={form.employeeCode} onChange={(e) => setForm({ ...form, employeeCode: e.target.value })} placeholder="EMP001" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">氏名 *</Label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="山田 太郎" />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">メールアドレス</Label>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="example@email.com" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">生年月日</Label>
              <Input type="date" value={form.birthDate} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} />
              <p className="text-xs text-muted-foreground">介護保険（40歳以上）の自動判定に使用します</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">雇用開始日</Label>
                <Input type="date" value={form.hireDate} onChange={(e) => setForm({ ...form, hireDate: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">退職日</Label>
                <Input type="date" value={form.terminationDate} onChange={(e) => setForm({ ...form, terminationDate: e.target.value })} />
                <p className="text-xs text-muted-foreground">設定すると在職者一覧から非表示になります</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">部署</Label>
                <Input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">役職</Label>
                <Input value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} />
              </div>
            </div>
            <div className="border-t border-border pt-3 space-y-3">
              <p className="text-xs font-semibold text-muted-foreground">給与設定</p>

              {/* 給与タイプ */}
              <div className="space-y-1">
                <Label className="text-xs">給与タイプ</Label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="wageType" value="hourly"
                      checked={form.wageType === "hourly"}
                      onChange={() => setForm({ ...form, wageType: "hourly" })}
                      className="accent-primary" />
                    <span className="text-sm">時給</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="wageType" value="monthly"
                      checked={form.wageType === "monthly"}
                      onChange={() => setForm({ ...form, wageType: "monthly" })}
                      className="accent-primary" />
                    <span className="text-sm">月給</span>
                  </label>
                </div>
              </div>

              {/* 給与金額 & 残業割増率 */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">{form.wageType === "hourly" ? "時給 (円/時)" : "月給 (円/月)"}</Label>
                  <Input type="number" value={form.hourlyWage}
                    onChange={(e) => setForm({ ...form, hourlyWage: Number(e.target.value) })}
                    placeholder={form.wageType === "hourly" ? "例: 1200" : "例: 250000"} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">残業割増率 (倍)</Label>
                  <Input type="number" step="0.01" value={form.overtimeWageRate}
                    onChange={(e) => setForm({ ...form, overtimeWageRate: Number(e.target.value) })}
                    placeholder="例: 1.25" />
                </div>
              </div>

              {/* 交通費 */}
              <div className="space-y-1">
                <Label className="text-xs">交通費計算方式</Label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="transportCalc" value="daily"
                      checked={form.transportationCalcType === "daily"}
                      onChange={() => setForm({ ...form, transportationCalcType: "daily" })}
                      className="accent-primary" />
                    <span className="text-sm">日額×出勤日数</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="transportCalc" value="monthly"
                      checked={form.transportationCalcType === "monthly"}
                      onChange={() => setForm({ ...form, transportationCalcType: "monthly" })}
                      className="accent-primary" />
                    <span className="text-sm">月額固定</span>
                  </label>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{form.transportationCalcType === "daily" ? "交通費日額 (円/日)" : "交通費月額 (円/月)"}</Label>
                <Input type="number" value={form.transportationDailyAmount}
                  onChange={(e) => setForm({ ...form, transportationDailyAmount: Number(e.target.value) })}
                  placeholder={form.transportationCalcType === "daily" ? "例: 500" : "例: 10000"} />
              </div>

              {/* 扶養人数 */}
              <div className="space-y-1">
                <Label className="text-xs">扶養人数 (源泉彴収税自動計算に使用)</Label>
                <Select value={String(form.dependents)} onValueChange={(v) => setForm({ ...form, dependents: Number(v) })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[0,1,2,3,4,5,6,7].map((n) => (
                      <SelectItem key={n} value={String(n)}>{n}人{n === 7 ? "以上" : ""}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* 社保・その他控除 */}
              <div className="space-y-1">
                <Label className="text-xs">その他控除額 (月額固定分)</Label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: "住民税 (円)", key: "residentTax" },
                  { label: "雇用保険 (円)", key: "employmentInsurance" },
                  { label: "健康保険 (円)", key: "healthInsurance" },
                  { label: "厚生年金 (円)", key: "pensionInsurance" },
                ].map(({ label, key }) => (
                  <div key={key} className="space-y-1">
                    <Label className="text-xs">{label}</Label>
                    <Input type="number" value={(form as any)[key]}
                      onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })} />
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">源泉彴収税は扶養人数と給与額から国税庁税額表を用いて自動計算されます。</p>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => { setShowForm(false); setEditEmployee(null); }}>キャンセル</Button>
            <Button onClick={handleSave} disabled={isSaving || !form.name || !form.employeeCode}>
              {isSaving ? "保存中..." : "保存"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ロール変更ダイアログ */}
      <Dialog open={!!editingUser} onOpenChange={(open) => !open && setEditingUser(null)}>
        <DialogContent className="max-w-xs mx-4">
          <DialogHeader>
            <DialogTitle>ロールの変更</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <p className="text-sm font-medium text-foreground">{editingUser?.name}</p>
              <p className="text-xs text-muted-foreground">{editingUser?.email}</p>
            </div>
            <div className="space-y-2">
              <Label className="text-xs">新しいロール</Label>
              <Select value={newRole} onValueChange={setNewRole}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">管理者 — 全機能・編集権限</SelectItem>
                  <SelectItem value="accounting">経理 — 給与・記録閲覧</SelectItem>
                  <SelectItem value="display">表示用 — 打刻のみ</SelectItem>
                  <SelectItem value="employee">従業員 — 自分のデータのみ</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setEditingUser(null)}>キャンセル</Button>
            <Button onClick={handleRoleSave} disabled={updateRoleMutation.isPending}>
              {updateRoleMutation.isPending ? "変更中..." : "変更する"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── 社員リストコンポーネント ─────────────────────────────────────────────────────

function EmployeeList({
  employees,
  isLoading,
  isAdmin,
  expandedId,
  setExpandedId,
  setShowQR,
  handleEdit,
  deleteMutation,
  usersList,
  setLinkingEmployee,
  setLinkUserId,
}: {
  employees: any[];
  isLoading: boolean;
  isAdmin: boolean;
  expandedId: number | null;
  setExpandedId: (id: number | null) => void;
  setShowQR: (emp: any) => void;
  handleEdit: (emp: any) => void;
  deleteMutation: any;
  usersList: any[];
  setLinkingEmployee: (emp: any) => void;
  setLinkUserId: (id: string) => void;
}) {
  if (isLoading) {
    return <div className="text-center py-8 text-muted-foreground text-sm">読み込み中...</div>;
  }
  if (employees.length === 0) {
    return <div className="text-center py-8 text-muted-foreground text-sm">社員が登録されていません</div>;
  }

  return (
    <>
      {employees.map((emp) => {
        const isExpanded = expandedId === emp.id;
        return (
          <div key={emp.id} className="bg-card rounded-xl border border-border overflow-hidden">
            <button
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors"
              onClick={() => setExpandedId(isExpanded ? null : emp.id)}
            >
              <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center shrink-0">
                <span className="text-sm font-bold text-primary">{emp.name[0]}</span>
              </div>
              <div className="flex-1 text-left">
                <p className="font-semibold text-foreground text-sm">{emp.name}</p>
                <p className="text-xs text-muted-foreground">{emp.email ?? emp.employeeCode}</p>
              </div>
              <div className="flex items-center gap-1">
                <div
                  role="button"
                  tabIndex={0}
                  className="p-1.5 rounded-lg hover:bg-primary/10 text-primary cursor-pointer"
                  onClick={(e) => { e.stopPropagation(); setShowQR(emp); }}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); setShowQR(emp); } }}
                >
                  <QrCode className="w-4 h-4" />
                </div>
                <ChevronRight className={`w-4 h-4 text-muted-foreground transition-transform ${isExpanded ? "rotate-90" : ""}`} />
              </div>
            </button>

            {isExpanded && (
              <div className="border-t border-border px-4 py-3 space-y-2">
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div><span className="text-muted-foreground">社員コード: </span><span className="font-medium">{emp.employeeCode}</span></div>
                  <div><span className="text-muted-foreground">部署: </span><span className="font-medium">{emp.department ?? "-"}</span></div>
                  <div><span className="text-muted-foreground">役職: </span><span className="font-medium">{emp.position ?? "-"}</span></div>
                  <div><span className="text-muted-foreground">時給: </span><span className="font-medium">¥{Number(emp.hourlyWage ?? 0).toLocaleString()}</span></div>
                  <div><span className="text-muted-foreground">交通費: </span><span className="font-medium">¥{Number(emp.transportationFee ?? 0).toLocaleString()}</span></div>
                  <div><span className="text-muted-foreground">雇用保険: </span><span className="font-medium">¥{Number(emp.employmentInsurance ?? 0).toLocaleString()}</span></div>
                </div>
                {isAdmin && (
                  <div className="space-y-2 pt-1">
                    {/* ユーザー紐付け状況 */}
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">ログインユーザー:</span>
                      <div className="flex items-center gap-1.5">
                        {emp.userId ? (
                          <>
                            <span className="text-green-600 font-medium">
                              {usersList?.find((u: any) => u.id === emp.userId)?.name ?? `ID:${emp.userId}`}
                            </span>
                            <button
                              className="text-muted-foreground hover:text-destructive"
                              onClick={() => { setLinkingEmployee(emp); setLinkUserId(String(emp.userId)); }}
                            >
                              <Link2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <button
                            className="text-primary hover:underline flex items-center gap-1"
                            onClick={() => { setLinkingEmployee(emp); setLinkUserId(""); }}
                          >
                            <Unlink className="w-3.5 h-3.5" />
                            <span>未紐付け — 紐付ける</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-2">
                    <Button size="sm" variant="outline" className="flex-1" onClick={() => handleEdit(emp)}>
                      <Pencil className="w-3.5 h-3.5 mr-1" />編集
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1 text-destructive border-destructive/30 hover:bg-destructive/10"
                      onClick={() => {
                        if (confirm(`${emp.name} を削除します？`)) {
                          deleteMutation.mutate({ id: emp.id });
                        }
                      }}
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1" />削除
                    </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
