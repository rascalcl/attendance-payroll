import { trpc } from "@/lib/trpc";
import { useState, useRef, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { AlarmClock, LogOut, Camera, X, CheckCircle2, Keyboard } from "lucide-react";
import { cn } from "@/lib/utils";

type Mode = "select" | "scanner" | "manual" | "confirm";
type AttendType = "checkin" | "checkout";

interface ScanResult {
  employeeCode: string;
  attendType: AttendType;
}

export default function AttendancePage() {
  const [mode, setMode] = useState<Mode>("select");
  const [attendType, setAttendType] = useState<AttendType>("checkin");
  const [breakMinutes, setBreakMinutes] = useState(60);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [scannerReady, setScannerReady] = useState(false);
  const scannerRef = useRef<any>(null);
  const scannerDivId = "qr-reader-div";

  const checkIn = trpc.attendance.checkIn.useMutation({
    onSuccess: (data) => {
      toast.success(`${data.employee.name} さんの出勤を記録しました`);
      setConfirmed(true);
      setTimeout(() => resetAll(), 2500);
    },
    onError: (err) => toast.error(err.message),
  });

  const checkOut = trpc.attendance.checkOut.useMutation({
    onSuccess: (data) => {
      const hours = Math.floor((data.workMinutes ?? 0) / 60);
      const mins = (data.workMinutes ?? 0) % 60;
      toast.success(`${data.employee.name} さんの退勤を記録しました（勤務 ${hours}時間${mins}分）`);
      setConfirmed(true);
      setTimeout(() => resetAll(), 2500);
    },
    onError: (err) => toast.error(err.message),
  });

  const getEmployee = trpc.employees.getByCode.useQuery(
    { code: scanResult?.employeeCode ?? "" },
    { enabled: !!scanResult?.employeeCode }
  );

  const resetAll = useCallback(() => {
    setConfirmed(false);
    setMode("select");
    setScanResult(null);
    setBreakMinutes(60);
    setManualCode("");
    setScannerReady(false);
  }, []);

  const stopScanner = useCallback(async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
      } catch (_) {}
      scannerRef.current = null;
    }
    setScannerReady(false);
  }, []);

  // スキャナーの起動（DOMが準備できてから）
  useEffect(() => {
    if (mode !== "scanner") {
      stopScanner();
      return;
    }

    let cancelled = false;

    const startScanner = async () => {
      // DOMが確実に存在するまで少し待つ
      await new Promise((r) => setTimeout(r, 300));
      if (cancelled) return;

      const el = document.getElementById(scannerDivId);
      if (!el) {
        toast.error("スキャナーの起動に失敗しました");
        setMode("select");
        return;
      }

      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        const scanner = new Html5Qrcode(scannerDivId);
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (decodedText: string) => {
            if (cancelled) return;
            stopScanner();
            setScanResult({ employeeCode: decodedText, attendType });
            setMode("confirm");
          },
          () => {}
        );
        if (!cancelled) setScannerReady(true);
      } catch (err: any) {
        if (cancelled) return;
        console.error("QR scanner error:", err);
        if (err?.message?.includes("Permission")) {
          toast.error("カメラのアクセスが拒否されました。手動入力をお使いください。");
        } else {
          toast.error("カメラの起動に失敗しました。手動入力をお使いください。");
        }
        setMode("manual");
      }
    };

    startScanner();

    return () => {
      cancelled = true;
      stopScanner();
    };
  }, [mode, attendType, stopScanner]);

  const handleSelectMode = (type: AttendType) => {
    setAttendType(type);
    setMode("scanner");
  };

  const handleManualSubmit = () => {
    if (!manualCode.trim()) return;
    setScanResult({ employeeCode: manualCode.trim(), attendType });
    setMode("confirm");
  };

  const handleConfirm = () => {
    if (!scanResult) return;
    const now = new Date();
    if (scanResult.attendType === "checkin") {
      checkIn.mutate({ employeeCode: scanResult.employeeCode, checkIn: now, breakMinutes });
    } else {
      checkOut.mutate({ employeeCode: scanResult.employeeCode, checkOut: now, breakMinutes });
    }
  };

  // ─── 完了画面 ───────────────────────────────────────────────────────────────
  if (confirmed) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-6">
        <CheckCircle2 className="w-20 h-20 text-green-500 mx-auto mb-4 animate-bounce" />
        <h2 className="text-xl font-bold text-foreground mb-2">
          {scanResult?.attendType === "checkin" ? "出勤を記録しました" : "退勤を記録しました"}
        </h2>
        <p className="text-muted-foreground text-sm">
          {getEmployee.data?.name ?? scanResult?.employeeCode}
        </p>
      </div>
    );
  }

  // ─── QRスキャン画面 ──────────────────────────────────────────────────────────
  if (mode === "scanner") {
    return (
      <div className="px-4 py-6 space-y-4">
        <div className="text-center">
          <div className={cn(
            "w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-2",
            attendType === "checkin" ? "bg-blue-100" : "bg-orange-100"
          )}>
            {attendType === "checkin"
              ? <AlarmClock className="w-6 h-6 text-blue-600" />
              : <LogOut className="w-6 h-6 text-orange-600" />
            }
          </div>
          <h2 className="text-lg font-bold text-foreground">
            {attendType === "checkin" ? "出勤" : "退勤"} — QRコードをスキャン
          </h2>
          <p className="text-sm text-muted-foreground">従業員のQRコードをカメラに向けてください</p>
        </div>

        {/* スキャナー領域 */}
        <div
          id={scannerDivId}
          className="rounded-xl overflow-hidden border-2 border-dashed border-border bg-muted min-h-[260px] flex items-center justify-center"
        >
          {!scannerReady && (
            <div className="text-center text-muted-foreground text-sm p-4">
              <Camera className="w-8 h-8 mx-auto mb-2 animate-pulse" />
              カメラを起動中...
            </div>
          )}
        </div>

        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => setMode("manual")}>
            <Keyboard className="w-4 h-4 mr-2" />
            手動入力
          </Button>
          <Button variant="outline" className="flex-1" onClick={resetAll}>
            <X className="w-4 h-4 mr-2" />
            キャンセル
          </Button>
        </div>
      </div>
    );
  }

  // ─── 手動入力画面 ────────────────────────────────────────────────────────────
  if (mode === "manual") {
    return (
      <div className="px-4 py-6 space-y-4">
        <div className="text-center">
          <div className={cn(
            "w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-2",
            attendType === "checkin" ? "bg-blue-100" : "bg-orange-100"
          )}>
            {attendType === "checkin"
              ? <AlarmClock className="w-6 h-6 text-blue-600" />
              : <LogOut className="w-6 h-6 text-orange-600" />
            }
          </div>
          <h2 className="text-lg font-bold text-foreground">
            {attendType === "checkin" ? "出勤" : "退勤"} — 社員コードを入力
          </h2>
        </div>

        <div className="space-y-2">
          <Label>社員コード</Label>
          <Input
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="例: EMP001"
            autoFocus
            onKeyDown={(e) => e.key === "Enter" && handleManualSubmit()}
          />
        </div>

        <div className="flex gap-2">
          <Button className="flex-1" onClick={handleManualSubmit} disabled={!manualCode.trim()}>
            確認へ進む
          </Button>
          <Button variant="outline" onClick={() => setMode("scanner")}>
            <Camera className="w-4 h-4 mr-1" />
            QRに戻る
          </Button>
        </div>
        <Button variant="ghost" className="w-full" onClick={resetAll}>
          <X className="w-4 h-4 mr-2" />
          キャンセル
        </Button>
      </div>
    );
  }

  // ─── 確認画面 ────────────────────────────────────────────────────────────────
  if (mode === "confirm" && scanResult) {
    const employee = getEmployee.data;
    const isLoading = checkIn.isPending || checkOut.isPending;

    return (
      <div className="px-4 py-6 space-y-5">
        <div className="text-center">
          <div className={cn(
            "w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-3",
            scanResult.attendType === "checkin" ? "bg-blue-100" : "bg-orange-100"
          )}>
            {scanResult.attendType === "checkin"
              ? <AlarmClock className="w-8 h-8 text-blue-600" />
              : <LogOut className="w-8 h-8 text-orange-600" />
            }
          </div>
          <h2 className="text-xl font-bold text-foreground">
            {scanResult.attendType === "checkin" ? "出勤登録" : "退勤登録"}
          </h2>
        </div>

        {/* 従業員情報 */}
        <div className="bg-card rounded-xl border border-border p-4 space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-sm text-muted-foreground">従業員</span>
            <span className="font-semibold text-foreground">
              {getEmployee.isLoading
                ? "読み込み中..."
                : employee
                ? employee.name
                : <span className="text-destructive text-sm">社員コード: {scanResult.employeeCode}（未登録）</span>
              }
            </span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-sm text-muted-foreground">日時</span>
            <span className="font-medium text-foreground text-sm">
              {new Date().toLocaleString("ja-JP", {
                year: "numeric", month: "2-digit", day: "2-digit",
                hour: "2-digit", minute: "2-digit"
              })}
            </span>
          </div>
        </div>

        {/* 休憩時間スライダー */}
        <div className="bg-card rounded-xl border border-border p-4 space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-sm font-medium text-foreground">休憩時間</span>
            <span className="text-lg font-bold text-primary">{breakMinutes}分</span>
          </div>
          <Slider
            value={[breakMinutes]}
            min={0}
            max={120}
            step={5}
            onValueChange={([v]) => setBreakMinutes(v)}
            className="w-full"
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>0分（休憩なし）</span>
            <span>60分（標準）</span>
            <span>120分</span>
          </div>
        </div>

        {/* ボタン */}
        <div className="space-y-3">
          <Button
            className="w-full h-12 text-base font-semibold"
            onClick={handleConfirm}
            disabled={isLoading || getEmployee.isLoading || !employee}
          >
            {isLoading
              ? "記録中..."
              : scanResult.attendType === "checkin"
              ? "出勤を記録する"
              : "退勤を記録する"
            }
          </Button>
          <Button variant="outline" className="w-full h-12" onClick={resetAll}>
            キャンセル
          </Button>
        </div>
      </div>
    );
  }

  // ─── 出退勤選択画面（メイン） ────────────────────────────────────────────────
  return (
    <div className="px-4 py-6">
      <div className="text-center mb-8">
        <p className="text-sm text-muted-foreground">
          {new Date().toLocaleDateString("ja-JP", {
            year: "numeric", month: "long", day: "numeric", weekday: "long"
          })}
        </p>
        <p className="text-3xl font-bold text-foreground mt-1 tabular-nums">
          {new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        {/* 出勤ボタン */}
        <button
          onClick={() => handleSelectMode("checkin")}
          className="aspect-square rounded-2xl bg-blue-50 border-2 border-blue-200 flex flex-col items-center justify-center gap-3 hover:bg-blue-100 active:scale-95 transition-all shadow-sm"
        >
          <div className="w-16 h-16 bg-blue-500 rounded-full flex items-center justify-center shadow-md">
            <AlarmClock className="w-8 h-8 text-white" />
          </div>
          <span className="text-base font-bold text-blue-700">出勤</span>
        </button>

        {/* 退勤ボタン */}
        <button
          onClick={() => handleSelectMode("checkout")}
          className="aspect-square rounded-2xl bg-orange-50 border-2 border-orange-200 flex flex-col items-center justify-center gap-3 hover:bg-orange-100 active:scale-95 transition-all shadow-sm"
        >
          <div className="w-16 h-16 bg-orange-500 rounded-full flex items-center justify-center shadow-md">
            <LogOut className="w-8 h-8 text-white" />
          </div>
          <span className="text-base font-bold text-orange-700">退勤</span>
        </button>
      </div>

      <p className="text-center text-xs text-muted-foreground mt-6">
        ボタンを押すとQRコードスキャンが起動します
      </p>
    </div>
  );
}
