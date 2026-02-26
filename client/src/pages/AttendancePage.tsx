import { trpc } from "@/lib/trpc";
import { useState, useRef, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  AlarmClock, LogOut, Camera, X, CheckCircle2,
  Keyboard, AlertCircle, Loader2, Users, Clock,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ─── フロー定義 ───────────────────────────────────────────────────────────────
// 出勤: select → scanner → processing（即checkIn） → done / error
// 退勤: select → scanner → validating（validateCheckout） → checkout_confirm（スライダー）→ processing（checkOut）→ done / error
// 手動: select → manual → [出勤: processing] / [退勤: validating] → ...

type Mode =
  | "select"
  | "scanner"
  | "manual"
  | "validating"       // 退勤バリデーション中（スピナー）
  | "checkout_confirm" // 退勤確認（スライダー）
  | "processing"       // API呼び出し中（スピナー）
  | "done"
  | "error";

type AttendType = "checkin" | "checkout";

// ─── カメラストリームのモジュールレベルキャッシュ ────────────────────────────────
let cachedStream: MediaStream | null = null;

async function getCachedStream(): Promise<MediaStream> {
  if (cachedStream && cachedStream.active) return cachedStream;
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
  const [checkoutEmployeeName, setCheckoutEmployeeName] = useState("");

  // 退勤バリデーション（スキャン直後に呼ぶ）
  const validateCheckout = trpc.attendance.validateCheckout.useQuery(
    { employeeCode },
    {
      enabled: mode === "validating" && !!employeeCode,
      retry: false,
    }
  );

  // バリデーション結果を監視してモード遷移
  useEffect(() => {
    if (mode !== "validating") return;
    if (validateCheckout.isSuccess && validateCheckout.data) {
      setCheckoutEmployeeName(validateCheckout.data.employee.name);
      setMode("checkout_confirm");
    } else if (validateCheckout.isError) {
      setErrorMessage(validateCheckout.error.message);
      setMode("error");
    }
  }, [mode, validateCheckout.isSuccess, validateCheckout.isError, validateCheckout.data, validateCheckout.error]);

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

  // 本日の打刻状況を取得（早期returnより前に呼ぶ必要あり）
  const { data: todayStatuses, isLoading: statusLoading } = trpc.attendance.todayStatus.useQuery(
    undefined,
    { refetchInterval: 30000 } // 30秒ごと自動更新
  );
  const workingCount = todayStatuses?.filter((s) => s.status === "working").length ?? 0;
  const doneCount = todayStatuses?.filter((s) => s.status === "done").length ?? 0;

  const resetAll = useCallback(() => {
    setMode("select");
    setEmployeeCode("");
    setManualCode("");
    setBreakMinutes(60);
    setErrorMessage("");
    setDoneMessage("");
    setCheckoutEmployeeName("");
  }, []);

  // QRスキャン検出時
  const handleQrDetected = useCallback(
    (code: string) => {
      setEmployeeCode(code);
      if (attendType === "checkin") {
        // 出勤：即API呼び出し
        setMode("processing");
        checkIn.mutate({ employeeCode: code, checkIn: new Date(), breakMinutes: 0 });
      } else {
        // 退勤：まずバリデーション
        setMode("validating");
      }
    },
    [attendType]
  );

  const handleQrError = useCallback((msg: string) => {
    setErrorMessage(msg);
    setMode("error");
  }, []);

  // 退勤確認画面から打刻実行
  const handleCheckoutConfirm = () => {
    setMode("processing");
    checkOut.mutate({ employeeCode, checkOut: new Date(), breakMinutes });
  };

  // 手動入力から打刻
  const handleManualSubmit = () => {
    if (!manualCode.trim()) return;
    const code = manualCode.trim();
    setEmployeeCode(code);
    if (attendType === "checkin") {
      setMode("processing");
      checkIn.mutate({ employeeCode: code, checkIn: new Date(), breakMinutes: 0 });
    } else {
      setMode("validating");
    }
  };

  // ─── 処理中・バリデーション中画面 ────────────────────────────────────────────
  if (mode === "processing" || mode === "validating") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-6 space-y-4">
        <Loader2 className="w-16 h-16 text-primary animate-spin" />
        <p className="text-base font-medium text-foreground">
          {mode === "validating" ? "確認中..." : "打刻中..."}
        </p>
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
              setEmployeeCode("");
              setMode("scanner");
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

  // ─── 退勤確認画面（スライダー） ──────────────────────────────────────────────
  if (mode === "checkout_confirm") {
    return (
      <div className="px-4 py-6 space-y-5">
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-orange-100 flex items-center justify-center mx-auto mb-3">
            <LogOut className="w-8 h-8 text-orange-600" />
          </div>
          <h2 className="text-xl font-bold text-foreground">退勤登録</h2>
          {checkoutEmployeeName && (
            <p className="text-sm text-muted-foreground mt-1 font-medium">{checkoutEmployeeName}</p>
          )}
          <p className="text-sm text-muted-foreground mt-1">
            休憩時間を確認してください
          </p>
        </div>

        {/* 休憩時間スライダー */}
        <div className="bg-card rounded-xl border border-border p-5 space-y-4">
          <div className="flex justify-between items-center">
            <span className="text-base font-medium text-foreground">休憩時間</span>
            <span className="text-2xl font-bold text-primary">{breakMinutes}分</span>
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

        <div className="space-y-3">
          <Button
            className="w-full h-12 text-base font-semibold bg-orange-500 hover:bg-orange-600"
            onClick={handleCheckoutConfirm}
          >
            退勤を記録する
          </Button>
          <Button variant="outline" className="w-full h-12" onClick={resetAll}>
            <X className="w-4 h-4 mr-2" />
            キャンセル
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
            {attendType === "checkin"
              ? "従業員のQRコードをカメラに向けてください"
              : "QRを読み取ると休憩時間の確認画面が表示されます"}
          </p>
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

        <div className="flex gap-2">
          <Button className="flex-1" onClick={handleManualSubmit} disabled={!manualCode.trim()}>
            {attendType === "checkin" ? "出勤を記録する" : "休憩時間の確認へ"}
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

  // ─── 出退勤選択画面（メイン） ──────────────────────────────────────────────
  return (
    <div className="px-4 py-6">
      <div className="text-center mb-6">
        <p className="text-sm text-muted-foreground">
          {new Date().toLocaleDateString("ja-JP", {
            year: "numeric", month: "long", day: "numeric", weekday: "long",
          })}
        </p>
        <p className="text-3xl font-bold text-foreground mt-1 tabular-nums">
          {new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })}
        </p>
      </div>

      {/* 本日の出勤状況サマリー */}
      <div className="bg-card border border-border rounded-xl p-4 mb-5">
        <div className="flex items-center gap-2 mb-3">
          <Users className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm font-medium text-foreground">本日の出勤状況</span>
        </div>
        {statusLoading ? (
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>読み込み中...</span>
          </div>
        ) : (
          <>
            <div className="flex gap-3 mb-3">
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-green-500" />
                <span className="text-sm text-foreground font-semibold">{workingCount}名</span>
                <span className="text-xs text-muted-foreground">出勤中</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-gray-400" />
                <span className="text-sm text-foreground font-semibold">{doneCount}名</span>
                <span className="text-xs text-muted-foreground">退勤済</span>
              </div>
            </div>
            {todayStatuses && todayStatuses.length > 0 ? (
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {todayStatuses
                  .filter((s) => s.status !== "absent")
                  .sort((a, b) => {
                    if (a.status === "working" && b.status !== "working") return -1;
                    if (a.status !== "working" && b.status === "working") return 1;
                    return 0;
                  })
                  .map((s) => (
                    <div key={s.employeeId} className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={s.status === "working" ? "default" : "secondary"}
                          className={cn(
                            "text-xs px-1.5 py-0",
                            s.status === "working" && "bg-green-500 hover:bg-green-500"
                          )}
                        >
                          {s.status === "working" ? "出勤中" : "退勤済"}
                        </Badge>
                        <span className="text-sm text-foreground">{s.employeeName}</span>
                      </div>
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock className="w-3 h-3" />
                        {s.checkIn && new Date(s.checkIn).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })}
                        {s.status === "done" && s.checkOut && (
                          <span>〜{new Date(s.checkOut).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })}</span>
                        )}
                      </div>
                    </div>
                  ))}
                {todayStatuses.filter((s) => s.status !== "absent").length === 0 && (
                  <p className="text-xs text-muted-foreground">本日の打刻はまだありません</p>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">本日の打刻はまだありません</p>
            )}
          </>
        )}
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
