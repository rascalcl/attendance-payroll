import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * 締日ベースの年月選択オプションを生成する。
 * 例：締日25日の場合、現在日付が26日以降なら翌月も選択肢に追加する。
 * @param closingDay 締日（デフォルト25）
 * @param count 遡る月数（デフォルト12）
 */
export function getYearMonthOptionsWithClosingDay(
  closingDay: number = 25,
  count: number = 12
): { value: string; label: string }[] {
  const now = new Date();
  const jstNow = new Date(now.getTime() + 9 * 60 * 60 * 1000); // JST
  const jstDay = jstNow.getUTCDate();
  const jstMonth = jstNow.getUTCMonth(); // 0-indexed
  const jstYear = jstNow.getUTCFullYear();

  // 締日を超えている場合、翌月まで含める（翌月分の集計が始まっているため）
  const latestMonth = jstDay > closingDay ? jstMonth + 1 : jstMonth;
  const latestYear = latestMonth > 11 ? jstYear + 1 : jstYear;
  const normalizedLatestMonth = latestMonth > 11 ? 0 : latestMonth;

  const options: { value: string; label: string }[] = [];
  for (let i = 0; i < count; i++) {
    let m = normalizedLatestMonth - i;
    let y = latestYear;
    while (m < 0) {
      m += 12;
      y -= 1;
    }
    const ym = `${y}-${String(m + 1).padStart(2, "0")}`;
    const label = `${y}年${m + 1}月`;
    options.push({ value: ym, label });
  }
  return options;
}

/**
 * 締日ベースのデフォルト年月（最新の集計対象月）を返す。
 */
export function getDefaultYearMonth(closingDay: number = 25): string {
  const now = new Date();
  const jstNow = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const jstDay = jstNow.getUTCDate();
  const jstMonth = jstNow.getUTCMonth();
  const jstYear = jstNow.getUTCFullYear();

  if (jstDay > closingDay) {
    // 翌月分が始まっている
    const nextMonth = jstMonth + 1;
    if (nextMonth > 11) {
      return `${jstYear + 1}-01`;
    }
    return `${jstYear}-${String(nextMonth + 1).padStart(2, "0")}`;
  }
  return `${jstYear}-${String(jstMonth + 1).padStart(2, "0")}`;
}
