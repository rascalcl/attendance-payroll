import * as cron from "node-cron";
import {
  getPayrollSettings,
  calculatePayrollFromAttendance,
  upsertPayrollRecord,
  getAllEmployees,
} from "./db";

const JST_OFFSET_HOURS = 9;

/**
 * 現在のJST日時から「最新の給与計算対象月」を返す。
 * 締日25日の場合、JST 26日以降なら翌月、それ以前なら当月。
 */
function getLatestYearMonth(closingDay: number): string {
  const nowUtc = new Date();
  const jstNow = new Date(nowUtc.getTime() + JST_OFFSET_HOURS * 60 * 60 * 1000);
  const jstDay = jstNow.getUTCDate();
  const jstMonth = jstNow.getUTCMonth(); // 0-indexed
  const jstYear = jstNow.getUTCFullYear();

  if (jstDay > closingDay) {
    const nextMonth = jstMonth + 1;
    if (nextMonth > 11) {
      return `${jstYear + 1}-01`;
    }
    return `${jstYear}-${String(nextMonth + 1).padStart(2, "0")}`;
  }
  return `${jstYear}-${String(jstMonth + 1).padStart(2, "0")}`;
}

let currentTask: ReturnType<typeof cron.schedule> | null = null;
let currentHour: number = -1;

/**
 * 給与自動再計算を実行する
 */
async function runPayrollAutoCalc() {
  const settings = await getPayrollSettings();
  if (!settings) {
    console.log("[PayrollCron] 設定が見つかりません。スキップします。");
    return;
  }

  const yearMonth = getLatestYearMonth(settings.closingDay);
  console.log(`[PayrollCron] 自動再計算開始: ${yearMonth}`);

  const employees = await getAllEmployees();
  let successCount = 0;
  let skipCount = 0;

  for (const emp of employees) {
    try {
      const result = await calculatePayrollFromAttendance(emp.id, yearMonth);
      if (result) {
        await upsertPayrollRecord(result);
        successCount++;
      } else {
        skipCount++;
      }
    } catch (err) {
      console.error(`[PayrollCron] 従業員ID=${emp.id} の計算エラー:`, err);
    }
  }

  console.log(
    `[PayrollCron] 自動再計算完了: ${yearMonth} | 成功=${successCount}件, スキップ=${skipCount}件`
  );
}

/**
 * cronジョブをスケジュールする（既存のジョブがあれば停止して再設定）
 * @param hour JST時刻（0-23）
 */
export function schedulePayrollCron(hour: number) {
  if (currentTask) {
    currentTask.stop();
    currentTask = null;
  }

  if (hour === currentHour && currentTask !== null) return;

  // JSTのhour時 = UTC (hour - 9 + 24) % 24 時
  const utcHour = (hour - JST_OFFSET_HOURS + 24) % 24;
  const cronExpression = `0 ${utcHour} * * *`; // 毎日UTC utcHour:00

  console.log(
    `[PayrollCron] スケジュール設定: JST ${hour}時 (UTC ${utcHour}時) | cron: ${cronExpression}`
  );

  currentTask = cron.schedule(cronExpression, async () => {
    await runPayrollAutoCalc();
  });

  currentHour = hour;
}

/**
 * 設定からcronジョブを初期化する
 */
export async function initPayrollCron() {
  const settings = await getPayrollSettings();
  const hour = settings?.autoCalcHour ?? 19;
  schedulePayrollCron(hour);
}
