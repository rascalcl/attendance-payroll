import { trpc } from "@/lib/trpc";
import { useState, useRef, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlarmClock, LogOut, Camera, X, CheckCircle2, Keyboard, AlertCircle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

// スキャン後のフロー:
//   select → scanner → (QR検出) → processing（API呼び出し中）
//                                    ↓ 成功 → done（完了画面）
//                                    ↓ エラー → error（エラー画面）
//   ※確認画面(confirm)は廃止し、スキャン直後に即打刻する
//   ※ただし休憩時間を設定したい場合は manual 経由で confirm を使う

type Mode = "select" | "scanner" | "manual" | "confirm" | "processing" | "done" | "error";
type AttendType = "checkin" | "checkout";

// ─── カメラストリームのモジュールレベルキャッシュ ────────────────────────────────
let cachedStream: MediaStream | null = null;

async function getCachedStream(): Promise<MediaStream> {
  if (cachedStream && cachedStream.active) {
    return cachedStream;
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "environment" },
  });
  cachedStream = stream;
  return stream;
}

// ─── QRスキャナーコンポーネント ──────────────────────────────────────────────
function QrScanner({
  onDetected,
  onError,
}: {
  onDetected: (code: string) => void;
  onError: (err: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const detectedRef = useRef(false);
  const barcodeDetectorRef = useRef<any>(null);
  const useJsQrRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    if (!barcodeDetectorRef.current && !useJsQrRef.current) {
      if ("BarcodeDetector" in window) {
        try {
          // @ts-ignore
          barcodeDetectorRef.current = new BarcodeDetector({ formats: ["qr_code"] });
        } catch (_) {
          useJsQrRef.current = true;
        }
      } else {
        useJsQrRef.current = true;
      }
    }

    const scanLoop = async () => {
      if (cancelled || detectedRef.current) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 3 || video.videoWidth === 0) {
        if (!cancelled) rafRef.current = requestAnimationFrame(scanLoop);
        return;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      try {
        if (barcodeDetectorRef.current) {
          const barcodes = await barcodeDetectorRef.current.detect(canvas);
          if (cancelled || detectedRef.current) return;
          if (barcodes.length > 0) {
            detectedRef.current = true;
            onDetected(barcodes[0].rawValue);
            return;
          }
        } else {
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const jsQR = (await import("jsqr")).default;
          if (cancelled || detectedRef.current) return;
          const code = jsQR(imageData.data, imageData.width, imageData.height);
          if (code) {
            detectedRef.current = true;
            onDetected(code.data);
            return;
          }
        }
      } catch (e) {
        console.error("QR scan error:", e);
      }

      if (!cancelled && !detectedRef.current) {
        rafRef.current = requestAnimationFrame(scanLoop);
      }
    };

    const startCamera = async () => {
      try {
        const stream = await getCachedStream();
        if (cancelled) return;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          try { await video.play(); } catch (_) {}
          if (!cancelled) scanLoop();
        }
      } catch (err: any) {
        if (cancelled) return;
        if (err?.name === "NotAllowedError") {
          onError("カメラのアクセスが拒否されました。手動入力をお使いください。");
        } else {
          onError("カメラの起動に失敗しました。手動入力をお使いください。");
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      detectedRef.current = true;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      const video = videoRef.current;
      if (video) {
        video.pause();
        video.srcObject = null;
      }
    };
  }, []);

  return (
    <div className="relative rounded-xl overflow-hidden bg-black" style={{ aspectRatio: "4/3" }}>
      <video ref={videoRef} className="w-full h-full object-cover" playsInline muted autoPlay />
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="w-48 h-48 border-2 border-white rounded-lg opacity-80 relative">
          <div className="absolute top-0 left-0 w-6 h-6 border-t-4 border-l-4 border-white rounded-tl-lg" />
          <div className="absolute top-0 right-0 w-6 h-6 border-t-4 border-r-4 border-white rounded-tr-lg" />
          <div className="absolute bottom-0 left-0 w-6 h-6 border-b-4 border-l-4 border-white rounded-bl-lg" />
          <div className="absolute bottom-0 right-0 w-6 h-6 border-b-4 border-r-4 border-white rounded-br-lg" />
        </div>
      </div>
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}

// ─── メインコンポーネント ─────────────────────────────────────────────────────
export default function AttendancePage() {
  const [mode, setMode] = useState<Mode>("select");
  const [attendType, setAttendType] = useState<AttendType>("checkin");
  const [breakMinutes, setBreakMinutes] = useState(60);
  const [employeeCode, setEmployeeCode] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [doneMessage, setDoneMessage] = useState("");
  const [doneType, setDoneType] = useState<AttendType>("checkin");

  const utils = trpc.useUtils();

  const checkIn = trpc.attendance.checkIn.useMutation({
    onSuccess: (data) => {
      setDoneMessage(data.employee.name);
      setDoneType("checkin");
      setMode("done");
      setTimeout(() => resetAll(), 2500);
    },
    onError: (err) => {
      setErrorMessage(err.message);
      setMode("error");
    },
  });

  const checkOut = trpc.attendance.checkOut.useMutation({
    onSuccess: (data) => {
      const hours = Math.floor((data.workMinutes ?? 0) / 60);
      const mins = (data.workMinutes ?? 0) % 60;
      setDoneMessage(`${data.employee.name}（勤務 ${hours}時間${mins}分）`);
      setDoneType("checkout");
      setMode("done");
      setTimeout(() => resetAll(), 2500);
    },
    onError: (err) => {
      setErrorMessage(err.message);
      setMode("error");
    },
  });

  const resetAll = useCallback(() => {
    setMode("select");
    setEmployeeCode("");
    setManualCode("");
    setBreakMinutes(60);
    setErrorMessage("");
    setDoneMessage("");
  }, []);

  // QRスキャン検出時：即API呼び出し（確認画面なし）
  const handleQrDetected = useCallback(
    (code: string) => {
      setEmployeeCode(code);
      setMode("processing");
      const now = new Date();
      if (attendType === "checkin") {
        checkIn.mutate({ employeeCode: code, checkIn: now, breakMinutes });
      } else {
        checkOut.mutate({ employeeCode: code, checkOut: now, breakMinutes });
      }
    },
    [attendType, breakMinutes]
  );

  const handleQrError = useCallback((msg: string) => {
    setErrorMessage(msg);
    setMode("error");
  }, []);

  // 手動入力からの確認画面経由（休憩時間を調整したい場合）
  const handleManualSubmit = () => {
    if (!manualCode.trim()) return;
    setEmployeeCode(manualCode.trim());
    setMode("confirm");
  };

  const handleConfirm = () => {
    const now = new Date();
    setMode("processing");
    if (attendType === "checkin") {
      checkIn.mutate({ employeeCode, checkIn: now, breakMinutes });
    } else {
      checkOut.mutate({ employeeCode, checkOut: now, breakMinutes });
    }
  };

  // ─── 処理中画面 ──────────────────────────────────────────────────────────────
  if (mode === "processing") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-6 space-y-4">
        <Loader2 className="w-16 h-16 text-primary animate-spin" />
        <p className="text-base font-medium text-foreground">打刻中...</p>
      </div>
    );
  }

  // ─── 完了画面 ───────────────────────────────────────────────────────────────
  if (mode === "done") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-6 space-y-4">
        <CheckCircle2 className="w-20 h-20 text-green-500 animate-bounce" />
        <div className="text-center space-y-1">
          <h2 className="text-xl font-bold text-foreground">
            {doneType === "checkin" ? "出勤を記録しました" : "退勤を記録しました"}
          </h2>
          <p className="text-sm text-muted-foreground">{doneMessage}</p>
        </div>
      </div>
    );
  }

  // ─── エラー画面 ──────────────────────────────────────────────────────────────
  if (mode === "error") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-6 space-y-6">
        <div className="w-20 h-20 rounded-full bg-red-100 flex items-center justify-center">
          <AlertCircle className="w-10 h-10 text-red-500" />
        </div>
        <div className="text-center space-y-2">
          <h2 className="text-xl font-bold text-foreground">打刻エラー</h2>
          <p className="text-sm text-muted-foreground leading-relaxed max-w-xs">
            {errorMessage || "打刻に失敗しました。もう一度お試しください。"}
          </p>
        </div>
        <div className="w-full max-w-xs space-y-3">
          <Button
            className="w-full h-12"
            onClick={() => {
              setErrorMessage("");
              setMode("scanner");
              setEmployeeCode("");
            }}
          >
            <Camera className="w-4 h-4 mr-2" />
            もう一度スキャンする
          </Button>
          <Button variant="outline" className="w-full h-12" onClick={resetAll}>
            <X className="w-4 h-4 mr-2" />
            最初に戻る
          </Button>
        </div>
      </div>
    );
  }

  // ─── QRスキャン画面 ──────────────────────────────────────────────────────────
  if (mode === "scanner") {
    return (
      <div className="px-4 py-6 space-y-4">
        <div className="text-center">
          <div
            className={cn(
              "w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-2",
              attendType === "checkin" ? "bg-blue-100" : "bg-orange-100"
            )}
          >
            {attendType === "checkin" ? (
              <AlarmClock className="w-6 h-6 text-blue-600" />
            ) : (
              <LogOut className="w-6 h-6 text-orange-600" />
            )}
          </div>
          <h2 className="text-lg font-bold text-foreground">
            {attendType === "checkin" ? "出勤" : "退勤"} — QRコードをスキャン
          </h2>
          <p className="text-sm text-muted-foreground">
            従業員のQRコードをカメラに向けてください
          </p>
        </div>

        {/* 休憩時間スライダー（スキャン前に設定） */}
        <div className="bg-card rounded-xl border border-border px-4 py-3 space-y-2">
          <div className="flex justify-between items-center">
            <span className="text-sm font-medium text-foreground">休憩時間</span>
            <span className="text-base font-bold text-primary">{breakMinutes}分</span>
          </div>
          <Slider
            value={[breakMinutes]}
            min={0}
            max={120}
            step={5}
            onValueChange={(v) => setBreakMinutes(v[0])}
            className="w-full"
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>0分</span>
            <span>60分（標準）</span>
            <span>120分</span>
          </div>
        </div>

        <QrScanner onDetected={handleQrDetected} onError={handleQrError} />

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
          <div
            className={cn(
              "w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-2",
              attendType === "checkin" ? "bg-blue-100" : "bg-orange-100"
            )}
          >
            {attendType === "checkin" ? (
              <AlarmClock className="w-6 h-6 text-blue-600" />
            ) : (
              <LogOut className="w-6 h-6 text-orange-600" />
            )}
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
            onValueChange={(v) => setBreakMinutes(v[0])}
            className="w-full"
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>0分（休憩なし）</span>
            <span>60分（標準）</span>
            <span>120分</span>
          </div>
        </div>

        <div className="flex gap-2">
          <Button className="flex-1" onClick={handleManualSubmit} disabled={!manualCode.trim()}>
            打刻する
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

  // ─── 確認画面（手動入力時のみ） ──────────────────────────────────────────────
  if (mode === "confirm") {
    const getEmployee = trpc.employees.getByCode.useQuery(
      { code: employeeCode },
      { enabled: !!employeeCode }
    );
    const employee = getEmployee.data;

    return (
      <div className="px-4 py-6 space-y-5">
        <div className="text-center">
          <div
            className={cn(
              "w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-3",
              attendType === "checkin" ? "bg-blue-100" : "bg-orange-100"
            )}
          >
            {attendType === "checkin" ? (
              <AlarmClock className="w-8 h-8 text-blue-600" />
            ) : (
              <LogOut className="w-8 h-8 text-orange-600" />
            )}
          </div>
          <h2 className="text-xl font-bold text-foreground">
            {attendType === "checkin" ? "出勤登録" : "退勤登録"}
          </h2>
        </div>

        <div className="bg-card rounded-xl border border-border p-4 space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-sm text-muted-foreground">従業員</span>
            <span className="font-semibold text-foreground">
              {getEmployee.isLoading ? "読み込み中..." : employee ? employee.name : (
                <span className="text-destructive text-sm">未登録（{employeeCode}）</span>
              )}
            </span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-sm text-muted-foreground">日時</span>
            <span className="font-medium text-foreground text-sm">
              {new Date().toLocaleString("ja-JP", {
                year: "numeric", month: "2-digit", day: "2-digit",
                hour: "2-digit", minute: "2-digit",
              })}
            </span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-sm text-muted-foreground">休憩時間</span>
            <span className="font-medium text-foreground text-sm">{breakMinutes}分</span>
          </div>
        </div>

        <div className="space-y-3">
          <Button
            className="w-full h-12 text-base font-semibold"
            onClick={handleConfirm}
            disabled={getEmployee.isLoading || !employee}
          >
            {attendType === "checkin" ? "出勤を記録する" : "退勤を記録する"}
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
            year: "numeric", month: "long", day: "numeric", weekday: "long",
          })}
        </p>
        <p className="text-3xl font-bold text-foreground mt-1 tabular-nums">
          {new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <button
          onClick={() => { setAttendType("checkin"); setMode("scanner"); }}
          className="aspect-square rounded-2xl bg-blue-50 border-2 border-blue-200 flex flex-col items-center justify-center gap-3 hover:bg-blue-100 active:scale-95 transition-all shadow-sm"
        >
          <div className="w-16 h-16 bg-blue-500 rounded-full flex items-center justify-center shadow-md">
            <AlarmClock className="w-8 h-8 text-white" />
          </div>
          <span className="text-base font-bold text-blue-700">出勤</span>
        </button>

        <button
          onClick={() => { setAttendType("checkout"); setMode("scanner"); }}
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
