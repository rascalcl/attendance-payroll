import { trpc } from "@/lib/trpc";
import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { toast } from "sonner";
import { AlarmClock, LogOut, Camera, X, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Html5Qrcode } from "html5-qrcode";

type Mode = "select" | "checkin" | "checkout" | "scanner" | "confirm";

interface ScanResult {
  employeeCode: string;
  employeeName?: string;
  mode: "checkin" | "checkout";
}

export default function AttendancePage() {
  const [mode, setMode] = useState<Mode>("select");
  const [breakMinutes, setBreakMinutes] = useState(60);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const qrRef = useRef<Html5Qrcode | null>(null);
  const scannerDivId = "qr-reader-attendance";

  const checkIn = trpc.attendance.checkIn.useMutation({
    onSuccess: (data) => {
      toast.success(`${data.employee.name} さんの出勤を記録しました`);
      setConfirmed(true);
      setTimeout(() => {
        setConfirmed(false);
        setMode("select");
        setScanResult(null);
        setBreakMinutes(60);
      }, 2500);
    },
    onError: (err) => toast.error(err.message),
  });

  const checkOut = trpc.attendance.checkOut.useMutation({
    onSuccess: (data) => {
      const hours = Math.floor((data.workMinutes ?? 0) / 60);
      const mins = (data.workMinutes ?? 0) % 60;
      toast.success(`${data.employee.name} さんの退勤を記録しました（勤務 ${hours}時間${mins}分）`);
      setConfirmed(true);
      setTimeout(() => {
        setConfirmed(false);
        setMode("select");
        setScanResult(null);
        setBreakMinutes(60);
      }, 2500);
    },
    onError: (err) => toast.error(err.message),
  });

  const getEmployee = trpc.employees.getByCode.useQuery(
    { code: scanResult?.employeeCode ?? "" },
    { enabled: !!scanResult?.employeeCode }
  );

  useEffect(() => {
    if (mode === "scanner" && !scanning) {
      startScanner();
    }
    if (mode !== "scanner") {
      stopScanner();
    }
    return () => {
      stopScanner();
    };
  }, [mode]);

  const startScanner = async () => {
    try {
      setScanning(true);
      const html5QrCode = new Html5Qrcode(scannerDivId);
      qrRef.current = html5QrCode;
      await html5QrCode.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        (decodedText) => {
          stopScanner();
          const currentMode = mode === "scanner" ? (document.getElementById("scan-mode-data")?.dataset.mode as "checkin" | "checkout") ?? "checkin" : "checkin";
          setScanResult({ employeeCode: decodedText, mode: currentMode });
          setMode("confirm");
        },
        () => {}
      );
    } catch (err) {
      console.error(err);
      toast.error("カメラの起動に失敗しました");
      setMode("select");
      setScanning(false);
    }
  };

  const stopScanner = () => {
    if (qrRef.current) {
      qrRef.current.stop().catch(() => {});
      qrRef.current = null;
    }
    setScanning(false);
  };

  const handleSelectMode = (m: "checkin" | "checkout") => {
    setMode("scanner");
    // モードをDOMに保存（スキャン完了時に参照）
    setTimeout(() => {
      const el = document.getElementById("scan-mode-data");
      if (el) el.dataset.mode = m;
    }, 100);
  };

  const handleConfirm = () => {
    if (!scanResult) return;
    const now = new Date();
    if (scanResult.mode === "checkin") {
      checkIn.mutate({ employeeCode: scanResult.employeeCode, checkIn: now, breakMinutes });
    } else {
      checkOut.mutate({ employeeCode: scanResult.employeeCode, checkOut: now, breakMinutes });
    }
  };

  const handleCancel = () => {
    setMode("select");
    setScanResult(null);
    setBreakMinutes(60);
    setConfirmed(false);
  };

  // 確認完了画面
  if (confirmed) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-6">
        <div className="text-center">
          <CheckCircle2 className="w-20 h-20 text-green-500 mx-auto mb-4 animate-bounce" />
          <h2 className="text-xl font-bold text-foreground mb-2">
            {scanResult?.mode === "checkin" ? "出勤を記録しました" : "退勤を記録しました"}
          </h2>
          <p className="text-muted-foreground text-sm">{getEmployee.data?.name ?? scanResult?.employeeCode}</p>
        </div>
      </div>
    );
  }

  // QRスキャン画面
  if (mode === "scanner") {
    return (
      <div className="px-4 py-6">
        <div id="scan-mode-data" className="hidden" />
        <div className="text-center mb-4">
          <Camera className="w-8 h-8 text-primary mx-auto mb-2" />
          <h2 className="text-lg font-bold">QRコードをスキャン</h2>
          <p className="text-sm text-muted-foreground">従業員のQRコードをカメラに向けてください</p>
        </div>
        <div id={scannerDivId} className="rounded-xl overflow-hidden border border-border" />
        <Button variant="outline" className="w-full mt-4" onClick={handleCancel}>
          <X className="w-4 h-4 mr-2" />
          キャンセル
        </Button>
      </div>
    );
  }

  // 確認画面（スキャン後）
  if (mode === "confirm" && scanResult) {
    const employee = getEmployee.data;
    const isLoading = checkIn.isPending || checkOut.isPending;

    return (
      <div className="px-4 py-6 space-y-6">
        <div className="text-center">
          <div className={cn(
            "w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-3",
            scanResult.mode === "checkin" ? "bg-blue-100" : "bg-orange-100"
          )}>
            {scanResult.mode === "checkin"
              ? <AlarmClock className="w-8 h-8 text-blue-600" />
              : <LogOut className="w-8 h-8 text-orange-600" />
            }
          </div>
          <h2 className="text-xl font-bold text-foreground">
            {scanResult.mode === "checkin" ? "出勤登録" : "退勤登録"}
          </h2>
        </div>

        {/* 従業員情報 */}
        <div className="bg-card rounded-xl border border-border p-4 space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-sm text-muted-foreground">従業員</span>
            <span className="font-semibold text-foreground">
              {getEmployee.isLoading ? "読み込み中..." : (employee?.name ?? scanResult.employeeCode)}
            </span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-sm text-muted-foreground">日時</span>
            <span className="font-medium text-foreground text-sm">
              {new Date().toLocaleString("ja-JP", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}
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
            <span>0分</span>
            <span>60分（標準）</span>
            <span>120分</span>
          </div>
        </div>

        {/* ボタン */}
        <div className="space-y-3">
          <Button
            className="w-full h-12 text-base font-semibold"
            onClick={handleConfirm}
            disabled={isLoading || getEmployee.isLoading}
          >
            {isLoading ? "記録中..." : (scanResult.mode === "checkin" ? "出勤を記録する" : "退勤を記録する")}
          </Button>
          <Button variant="outline" className="w-full h-12" onClick={handleCancel}>
            キャンセル
          </Button>
        </div>
      </div>
    );
  }

  // 出退勤選択画面（メイン）
  return (
    <div className="px-4 py-6">
      <div className="text-center mb-8">
        <p className="text-sm text-muted-foreground">
          {new Date().toLocaleDateString("ja-JP", { year: "numeric", month: "long", day: "numeric", weekday: "long" })}
        </p>
        <p className="text-2xl font-bold text-foreground mt-1">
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
        ボタンを押してQRコードをスキャンしてください
      </p>
    </div>
  );
}
