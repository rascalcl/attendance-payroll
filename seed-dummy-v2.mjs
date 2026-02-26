/**
 * ダミーデータ再投入スクリプト（締日ベース版）
 * 
 * 締日: 25日
 * 出勤期間: 2025年11月26日〜2026年2月25日
 * 
 * 給与月の対応:
 *   2025-12月分: 2025/11/26 〜 2025/12/25 の出勤
 *   2026-01月分: 2025/12/26 〜 2026/01/25 の出勤
 *   2026-02月分: 2026/01/26 〜 2026/02/25 の出勤
 * 
 * ※ 2025/11/26〜2025/11/25 は期間が逆転するため11月分は存在しない（正しい動作）
 */
import mysql from "mysql2/promise";
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, ".env") });

const DB_URL = process.env.DATABASE_URL;
if (!DB_URL) {
  console.error("DATABASE_URL not set");
  process.exit(1);
}

// ─── 乱数ユーティリティ ────────────────────────────────────────────────────────
function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ─── 従業員マスタ ──────────────────────────────────────────────────────────────
const EMPLOYEES = [
  { name: "田中 太郎",   code: "EMP001", dept: "営業部",   pos: "主任",    wage: 1200, transport: 500,  dependents: 1, residentTax: 8500,  empIns: true  },
  { name: "佐藤 花子",   code: "EMP002", dept: "総務部",   pos: "スタッフ", wage: 1050, transport: 300,  dependents: 0, residentTax: 6200,  empIns: true  },
  { name: "鈴木 一郎",   code: "EMP003", dept: "営業部",   pos: "スタッフ", wage: 1100, transport: 700,  dependents: 2, residentTax: 9800,  empIns: true  },
  { name: "高橋 美咲",   code: "EMP004", dept: "経理部",   pos: "リーダー", wage: 1300, transport: 400,  dependents: 0, residentTax: 11200, empIns: true  },
  { name: "伊藤 健二",   code: "EMP005", dept: "製造部",   pos: "スタッフ", wage: 980,  transport: 600,  dependents: 3, residentTax: 7400,  empIns: true  },
  { name: "渡辺 さくら", code: "EMP006", dept: "総務部",   pos: "スタッフ", wage: 1020, transport: 250,  dependents: 0, residentTax: 5800,  empIns: false },
  { name: "山本 浩司",   code: "EMP007", dept: "製造部",   pos: "主任",    wage: 1150, transport: 800,  dependents: 1, residentTax: 9100,  empIns: true  },
  { name: "中村 由美",   code: "EMP008", dept: "経理部",   pos: "スタッフ", wage: 1080, transport: 350,  dependents: 0, residentTax: 6900,  empIns: true  },
  { name: "小林 翔太",   code: "EMP009", dept: "営業部",   pos: "スタッフ", wage: 1000, transport: 450,  dependents: 0, residentTax: 5500,  empIns: false },
  { name: "加藤 恵子",   code: "EMP010", dept: "製造部",   pos: "リーダー", wage: 1250, transport: 650,  dependents: 2, residentTax: 10400, empIns: true  },
];

// ─── 締日ベースの給与月を判定する ──────────────────────────────────────────────
const CLOSING_DAY = 25;

/**
 * 日付から給与月（締日ベース）を返す
 * 締日25日の場合:
 *   11/26〜12/25 → "2025-12"
 *   12/26〜01/25 → "2026-01"
 *   01/26〜02/25 → "2026-02"
 */
function getPayrollYearMonth(date) {
  const d = date.getDate();
  const m = date.getMonth() + 1; // 1-12
  const y = date.getFullYear();
  if (d > CLOSING_DAY) {
    // 翌月分
    const nextMonth = m === 12 ? 1 : m + 1;
    const nextYear = m === 12 ? y + 1 : y;
    return `${nextYear}-${String(nextMonth).padStart(2, "0")}`;
  } else {
    // 当月分
    return `${y}-${String(m).padStart(2, "0")}`;
  }
}

// ─── 期間内の月〜金を週ごとに取得 ──────────────────────────────────────────────
function getWeekdaysByWeek(startDate, endDate) {
  const weeks = {};
  const cur = new Date(startDate);
  while (cur <= endDate) {
    const dow = cur.getDay();
    if (dow >= 1 && dow <= 5) {
      const monday = new Date(cur);
      monday.setDate(cur.getDate() - (dow - 1));
      const key = monday.toISOString().slice(0, 10);
      if (!weeks[key]) weeks[key] = [];
      weeks[key].push(new Date(cur));
    }
    cur.setDate(cur.getDate() + 1);
  }
  return Object.values(weeks);
}

// ─── 簡易源泉徴収計算 ─────────────────────────────────────────────────────────
function calcWithholding(monthlyBase, dependents) {
  const rates = [0.03063, 0.02042, 0.01021, 0.00510];
  const rate = rates[Math.min(dependents, 3)];
  return Math.floor(monthlyBase * rate / 100) * 100;
}

// ─── メイン処理 ────────────────────────────────────────────────────────────────
async function main() {
  const conn = await mysql.createConnection(DB_URL);
  console.log("DB接続成功");

  try {
    // 既存ダミーデータを削除
    console.log("既存ダミーデータを削除中...");
    const codes = EMPLOYEES.map(e => `'${e.code}'`).join(",");
    const [existingEmps] = await conn.execute(`SELECT id FROM employees WHERE employeeCode IN (${codes})`);
    if (existingEmps.length > 0) {
      const ids = existingEmps.map(e => e.id).join(",");
      await conn.execute(`DELETE FROM payroll_records WHERE employeeId IN (${ids})`);
      await conn.execute(`DELETE FROM attendance_records WHERE employeeId IN (${ids})`);
      await conn.execute(`DELETE FROM payroll_adjustments WHERE employeeId IN (${ids})`);
      await conn.execute(`DELETE FROM emp_resident_tax WHERE employeeId IN (${ids})`);
      await conn.execute(`DELETE FROM emp_emp_insurance WHERE employeeId IN (${ids})`);
      await conn.execute(`DELETE FROM employee_tax_settings WHERE employeeId IN (${ids})`);
      await conn.execute(`DELETE FROM transportation_settings WHERE employeeId IN (${ids})`);
      await conn.execute(`DELETE FROM wage_histories WHERE employeeId IN (${ids})`);
      await conn.execute(`DELETE FROM employees WHERE id IN (${ids})`);
      console.log(`  ${existingEmps.length}名の既存データを削除`);
    }

    // ─── 従業員登録 ──────────────────────────────────────────────────────────
    console.log("従業員を登録中...");
    const empIds = [];
    for (const emp of EMPLOYEES) {
      const [result] = await conn.execute(
        `INSERT INTO employees (employeeCode, name, department, position, hourlyWage, overtimeWage, transportationFee, isActive, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, NOW(), NOW())`,
        [emp.code, emp.name, emp.dept, emp.pos, emp.wage, Math.floor(emp.wage * 1.25), emp.transport]
      );
      empIds.push(result.insertId);
      console.log(`  ${emp.name} (ID: ${result.insertId})`);
    }

    // ─── 各種設定登録 ─────────────────────────────────────────────────────────
    console.log("各種設定を登録中...");
    for (let i = 0; i < EMPLOYEES.length; i++) {
      const emp = EMPLOYEES[i];
      const empId = empIds[i];
      const distKm = (emp.transport / 37).toFixed(1);

      await conn.execute(
        `INSERT INTO wage_histories (employeeId, wageType, hourlyWage, overtimeWageRate, effectiveFrom, note, createdAt)
         VALUES (?, 'hourly', ?, 1.25, '2025-11-01', '初期設定', NOW())`,
        [empId, emp.wage]
      );
      await conn.execute(
        `INSERT INTO transportation_settings (employeeId, distanceKm, dailyAmount, calculationType, effectiveFrom, note, createdAt, updatedAt)
         VALUES (?, ?, ?, 'daily', '2025-11-01', '通勤交通費', NOW(), NOW())`,
        [empId, distKm, emp.transport]
      );
      await conn.execute(
        `INSERT INTO employee_tax_settings (employeeId, dependents, useWithholdingTable, fixedWithholdingTax, updatedAt)
         VALUES (?, ?, 1, 0, NOW())`,
        [empId, emp.dependents]
      );
      await conn.execute(
        `INSERT INTO emp_resident_tax (employeeId, monthlyAmount, effectiveFrom, note, updatedAt)
         VALUES (?, ?, '2025-06', '令和7年度分', NOW())`,
        [empId, emp.residentTax]
      );
      await conn.execute(
        `INSERT INTO emp_emp_insurance (employeeId, isApplicable, calculationType, rate, fixedAmount, updatedAt)
         VALUES (?, ?, 'rate', 0.0060, 0, NOW())`,
        [empId, emp.empIns ? 1 : 0]
      );
    }
    console.log("  設定登録完了");

    // ─── 出退勤記録の生成 ─────────────────────────────────────────────────────
    console.log("出退勤記録を生成中...");
    // new Date(y, m, d) はESTローカル時刻で生成（サーバータイムゾーンに合わせる）
    const startDate = new Date(2025, 10, 26); // 2025-11-26 EST
    const endDate = new Date(2026, 1, 25);   // 2026-02-25 EST
    const weekdaysByWeek = getWeekdaysByWeek(startDate, endDate);

    // サーバーのESTローカル時刻をMySQL形式に変換（サーバーサイドもnew Date(y,m,d,h,i)でESTローカル時刻を使用）
    const toLocalStr = (d) => {
      const pad = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    };

    // 月別集計（締日ベース）
    const monthlyData = {}; // { empIdx: { "2025-12": { days, workMins, overtimeMins } } }
    let totalAttendance = 0;

    // バルクINSERT用バッファ
    const attendanceBatch = [];

    for (let i = 0; i < EMPLOYEES.length; i++) {
      const empId = empIds[i];
      monthlyData[i] = {};

      for (const weekDays of weekdaysByWeek) {
        const maxDays = Math.min(weekDays.length, 5);
        const minDays = Math.min(3, maxDays);
        const numWorkDays = randInt(minDays, maxDays);
        const selectedDays = shuffle(weekDays).slice(0, numWorkDays);

        for (const day of selectedDays) {
          const checkInHour = randInt(9, 10);
          const checkInMin = randInt(0, 59);
          const workHours = randInt(4, 6);
          const workMinsExtra = randInt(0, 59);
          const totalWorkMins = workHours * 60 + workMinsExtra;

          const checkIn = new Date(day);
          checkIn.setHours(checkInHour, checkInMin, 0, 0);

          const checkOut = new Date(checkIn);
          checkOut.setMinutes(checkOut.getMinutes() + totalWorkMins + 60);

          const maxCheckOut = new Date(day);
          maxCheckOut.setHours(17, 0, 0, 0);
          if (checkOut > maxCheckOut) checkOut.setTime(maxCheckOut.getTime());

          const actualWorkMins = Math.max(0, Math.floor((checkOut - checkIn) / 60000) - 60);
          const overtimeMins = Math.max(0, actualWorkMins - 480);

          attendanceBatch.push([empId, toLocalStr(checkIn), toLocalStr(checkOut), 60, actualWorkMins, overtimeMins]);
          totalAttendance++;

          // 締日ベースで給与月を判定
          const ym = getPayrollYearMonth(day);
          if (!monthlyData[i][ym]) {
            monthlyData[i][ym] = { days: 0, workMins: 0, overtimeMins: 0 };
          }
          monthlyData[i][ym].days++;
          monthlyData[i][ym].workMins += actualWorkMins;
          monthlyData[i][ym].overtimeMins += overtimeMins;
        }
      }
    }

    // バルクINSERT（出退勤記録）
    const batchSize = 100;
    for (let i = 0; i < attendanceBatch.length; i += batchSize) {
      const chunk = attendanceBatch.slice(i, i + batchSize);
      const placeholders = chunk.map(() => "(?, ?, ?, ?, ?, ?, NOW(), NOW())").join(", ");
      const values = chunk.flat();
      await conn.execute(
        `INSERT INTO attendance_records (employeeId, checkIn, checkOut, breakMinutes, workMinutes, overtimeMinutes, createdAt, updatedAt) VALUES ${placeholders}`,
        values
      );
    }
    console.log(`  出退勤記録 ${totalAttendance}件 登録完了`);

    // ─── 給与明細の生成（締日ベース） ─────────────────────────────────────────
    console.log("給与明細を生成中...");
    let totalPayroll = 0;

    // 対象給与月: 2025-12, 2026-01, 2026-02（2025-11は存在しない）
    for (let i = 0; i < EMPLOYEES.length; i++) {
      const empId = empIds[i];
      const emp = EMPLOYEES[i];

      for (const [ym, monthly] of Object.entries(monthlyData[i])) {
        if (monthly.days === 0) continue;

        const normalMins = monthly.workMins - monthly.overtimeMins;
        const normalWage = Math.floor((normalMins / 60) * emp.wage);
        const overtimeWage = Math.floor((monthly.overtimeMins / 60) * emp.wage * 1.25);
        const transportFee = emp.transport * monthly.days;
        const grossWage = normalWage + overtimeWage + transportFee;

        const monthlyBase = normalWage + overtimeWage;
        const withholdingTax = calcWithholding(monthlyBase, emp.dependents);
        const employmentIns = emp.empIns ? Math.floor(grossWage * 0.006) : 0;
        const residentTax = emp.residentTax;

        const totalDeduction = withholdingTax + employmentIns + residentTax;
        const netWage = grossWage - totalDeduction;

        const transportNote = `${monthly.days}日 × ¥${emp.transport.toLocaleString()}`;
        const withholdingNote = `令和7年分税額表 扶養${emp.dependents}人`;

        // 2025-12は確定済み、2026-01・02は未確定
        const isConfirmed = ym <= "2025-12" ? 1 : 0;

        await conn.execute(
          `INSERT INTO payroll_records
            (employeeId, yearMonth, workDays, normalWorkMinutes, overtimeMinutes,
             hourlyWage, normalWage, overtimeWage, transportationFee, adjustmentAmount,
             grossWage, residentTax, withholdingTax, employmentInsurance,
             healthInsurance, pensionInsurance, incomeTax, refund, yearEndAdjustment,
             totalDeduction, netWage, isConfirmed, transportationNote, withholdingNote, adjustmentNote,
             createdAt, updatedAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 0, 0, 0, 0, 0, ?, ?, ?, ?, ?, NULL, NOW(), NOW())`,
          [
            empId, ym, monthly.days, normalMins, monthly.overtimeMins,
            emp.wage, normalWage, overtimeWage, transportFee,
            grossWage, residentTax, withholdingTax, employmentIns,
            totalDeduction, netWage, isConfirmed,
            transportNote, withholdingNote
          ]
        );
        totalPayroll++;
      }
    }
    console.log(`  給与明細 ${totalPayroll}件 登録完了`);

    // ─── 結果サマリー ─────────────────────────────────────────────────────────
    const [payrollSummary] = await conn.execute(
      `SELECT yearMonth, COUNT(*) as cnt FROM payroll_records 
       WHERE employeeId IN (${empIds.join(",")})
       GROUP BY yearMonth ORDER BY yearMonth`
    );

    console.log("\n✅ ダミーデータ投入完了！");
    console.log(`  従業員: ${EMPLOYEES.length}名`);
    console.log(`  出退勤記録: ${totalAttendance}件`);
    console.log(`  給与明細: ${totalPayroll}件`);
    console.log("\n=== 給与月別件数（締日ベース）===");
    payrollSummary.forEach(p => {
      const [y, m] = p.yearMonth.split("-").map(Number);
      const prevM = m === 1 ? 12 : m - 1;
      const prevY = m === 1 ? y - 1 : y;
      console.log(`  ${p.yearMonth}分 (${prevY}/${String(prevM).padStart(2,"0")}/26〜${y}/${String(m).padStart(2,"0")}/25): ${p.cnt}名`);
    });

  } finally {
    await conn.end();
  }
}

main().catch(err => {
  console.error("エラー:", err);
  process.exit(1);
});
