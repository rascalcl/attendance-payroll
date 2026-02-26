/**
 * ダミーデータ生成スクリプト
 * 従業員10名、2025年11月26日〜2026年2月25日
 * 月〜金のうち3〜5日出勤、9:00〜17:00の間の4〜6時間勤務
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
function randChoice(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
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
  { name: "田中 太郎",   code: "EMP001", dept: "営業部",   pos: "主任",   wage: 1200, transport: 500,  dependents: 1, residentTax: 8500,  empIns: true  },
  { name: "佐藤 花子",   code: "EMP002", dept: "総務部",   pos: "スタッフ", wage: 1050, transport: 300,  dependents: 0, residentTax: 6200,  empIns: true  },
  { name: "鈴木 一郎",   code: "EMP003", dept: "営業部",   pos: "スタッフ", wage: 1100, transport: 700,  dependents: 2, residentTax: 9800,  empIns: true  },
  { name: "高橋 美咲",   code: "EMP004", dept: "経理部",   pos: "リーダー", wage: 1300, transport: 400,  dependents: 0, residentTax: 11200, empIns: true  },
  { name: "伊藤 健二",   code: "EMP005", dept: "製造部",   pos: "スタッフ", wage: 980,  transport: 600,  dependents: 3, residentTax: 7400,  empIns: true  },
  { name: "渡辺 さくら", code: "EMP006", dept: "総務部",   pos: "スタッフ", wage: 1020, transport: 250,  dependents: 0, residentTax: 5800,  empIns: false },
  { name: "山本 浩司",   code: "EMP007", dept: "製造部",   pos: "主任",   wage: 1150, transport: 800,  dependents: 1, residentTax: 9100,  empIns: true  },
  { name: "中村 由美",   code: "EMP008", dept: "経理部",   pos: "スタッフ", wage: 1080, transport: 350,  dependents: 0, residentTax: 6900,  empIns: true  },
  { name: "小林 翔太",   code: "EMP009", dept: "営業部",   pos: "スタッフ", wage: 1000, transport: 450,  dependents: 0, residentTax: 5500,  empIns: false },
  { name: "加藤 恵子",   code: "EMP010", dept: "製造部",   pos: "リーダー", wage: 1250, transport: 650,  dependents: 2, residentTax: 10400, empIns: true  },
];

// ─── 期間内の月〜金を週ごとに取得 ──────────────────────────────────────────────
function getWeekdaysByWeek(startDate, endDate) {
  const weeks = {};
  const cur = new Date(startDate);
  while (cur <= endDate) {
    const dow = cur.getDay(); // 0=日, 1=月, ..., 5=金, 6=土
    if (dow >= 1 && dow <= 5) {
      // 週のキー（月曜日の日付）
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

// ─── 給与計算ロジック（簡易版） ────────────────────────────────────────────────
function calcWithholding(monthlyGross, dependents) {
  // 簡易源泉徴収（扶養0人: 約3.063%、1人: 約2.042%、2人以上: 約1.021%）
  const rates = [0.03063, 0.02042, 0.01021, 0.00510];
  const rate = rates[Math.min(dependents, 3)];
  return Math.floor(monthlyGross * rate / 100) * 100;
}

function calcEmploymentInsurance(grossWage, applicable) {
  if (!applicable) return 0;
  return Math.floor(grossWage * 0.006);
}

// ─── メイン処理 ────────────────────────────────────────────────────────────────
async function main() {
  const conn = await mysql.createConnection(DB_URL);
  console.log("DB接続成功");

  try {
    // 既存ダミーデータを削除（EMP001〜EMP010）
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
      console.log(`  ${emp.name} (ID: ${result.insertId}) 登録完了`);
    }

    // ─── 給与設定（時給履歴） ─────────────────────────────────────────────────
    console.log("時給履歴を登録中...");
    for (let i = 0; i < EMPLOYEES.length; i++) {
      const emp = EMPLOYEES[i];
      const empId = empIds[i];
      await conn.execute(
        `INSERT INTO wage_histories (employeeId, wageType, hourlyWage, overtimeWageRate, effectiveFrom, note, createdAt)
         VALUES (?, 'hourly', ?, 1.25, '2025-11-01', '初期設定', NOW())`,
        [empId, emp.wage]
      );
    }

    // ─── 交通費設定 ───────────────────────────────────────────────────────────
    console.log("交通費設定を登録中...");
    for (let i = 0; i < EMPLOYEES.length; i++) {
      const emp = EMPLOYEES[i];
      const empId = empIds[i];
      const distKm = (emp.transport / 37).toFixed(1); // 概算距離
      await conn.execute(
        `INSERT INTO transportation_settings (employeeId, distanceKm, dailyAmount, calculationType, effectiveFrom, note, createdAt, updatedAt)
         VALUES (?, ?, ?, 'daily', '2025-11-01', '通勤交通費', NOW(), NOW())`,
        [empId, distKm, emp.transport]
      );
    }

    // ─── 源泉徴収設定 ─────────────────────────────────────────────────────────
    console.log("源泉徴収設定を登録中...");
    for (let i = 0; i < EMPLOYEES.length; i++) {
      const emp = EMPLOYEES[i];
      const empId = empIds[i];
      await conn.execute(
        `INSERT INTO employee_tax_settings (employeeId, dependents, useWithholdingTable, fixedWithholdingTax, updatedAt)
         VALUES (?, ?, 1, 0, NOW())`,
        [empId, emp.dependents]
      );
    }

    // ─── 市県民税設定 ─────────────────────────────────────────────────────────
    console.log("市県民税設定を登録中...");
    for (let i = 0; i < EMPLOYEES.length; i++) {
      const emp = EMPLOYEES[i];
      const empId = empIds[i];
      await conn.execute(
        `INSERT INTO emp_resident_tax (employeeId, monthlyAmount, effectiveFrom, note, updatedAt)
         VALUES (?, ?, '2025-06', '令和7年度分', NOW())`,
        [empId, emp.residentTax]
      );
    }

    // ─── 雇用保険設定 ─────────────────────────────────────────────────────────
    console.log("雇用保険設定を登録中...");
    for (let i = 0; i < EMPLOYEES.length; i++) {
      const emp = EMPLOYEES[i];
      const empId = empIds[i];
      await conn.execute(
        `INSERT INTO emp_emp_insurance (employeeId, isApplicable, calculationType, rate, fixedAmount, updatedAt)
         VALUES (?, ?, 'rate', 0.0060, 0, NOW())`,
        [empId, emp.empIns ? 1 : 0]
      );
    }

    // ─── 出退勤記録の生成 ─────────────────────────────────────────────────────
    console.log("出退勤記録を生成中...");
    const startDate = new Date("2025-11-26");
    const endDate = new Date("2026-02-25");
    const weekdaysByWeek = getWeekdaysByWeek(startDate, endDate);

    let totalAttendance = 0;
    // 月別の出勤記録を集計するための構造
    const monthlyData = {}; // { empIdx: { "2025-12": { days, workMins, transportDays } } }

    for (let i = 0; i < EMPLOYEES.length; i++) {
      const empId = empIds[i];
      const emp = EMPLOYEES[i];
      monthlyData[i] = {};

      for (const weekDays of weekdaysByWeek) {
        // 週の出勤日数: 3〜5日（ただし週の平日数を超えない）
        const maxDays = Math.min(weekDays.length, 5);
        const minDays = Math.min(3, maxDays);
        const numWorkDays = randInt(minDays, maxDays);
        const selectedDays = shuffle(weekDays).slice(0, numWorkDays);

        for (const day of selectedDays) {
          // 出勤時刻: 9:00〜11:00の間
          const checkInHour = randInt(9, 10);
          const checkInMin = randInt(0, 59);
          // 勤務時間: 4〜6時間
          const workHours = randInt(4, 6);
          const workMins = randInt(0, 59);
          const totalWorkMins = workHours * 60 + workMins;

          const checkIn = new Date(day);
          checkIn.setHours(checkInHour, checkInMin, 0, 0);

          const checkOut = new Date(checkIn);
          checkOut.setMinutes(checkOut.getMinutes() + totalWorkMins + 60); // 60分休憩込み

          // 17:00を超えないよう調整
          const maxCheckOut = new Date(day);
          maxCheckOut.setHours(17, 0, 0, 0);
          if (checkOut > maxCheckOut) {
            checkOut.setTime(maxCheckOut.getTime());
          }

          const actualWorkMins = Math.max(0, Math.floor((checkOut - checkIn) / 60000) - 60);
          const overtimeMins = Math.max(0, actualWorkMins - 480);

          // UTC→JST補正（DBにJSTで保存）
          const toJST = (d) => {
            const jst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
            return jst.toISOString().replace("T", " ").replace("Z", "").slice(0, 19);
          };

          await conn.execute(
            `INSERT INTO attendance_records (employeeId, checkIn, checkOut, breakMinutes, workMinutes, overtimeMinutes, createdAt, updatedAt)
             VALUES (?, ?, ?, 60, ?, ?, NOW(), NOW())`,
            [empId, toJST(checkIn), toJST(checkOut), actualWorkMins, overtimeMins]
          );
          totalAttendance++;

          // 月別集計
          const ym = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}`;
          if (!monthlyData[i][ym]) {
            monthlyData[i][ym] = { days: 0, workMins: 0, overtimeMins: 0 };
          }
          monthlyData[i][ym].days++;
          monthlyData[i][ym].workMins += actualWorkMins;
          monthlyData[i][ym].overtimeMins += overtimeMins;
        }
      }
    }
    console.log(`  出退勤記録 ${totalAttendance}件 登録完了`);

    // ─── 給与明細の生成（月次） ───────────────────────────────────────────────
    console.log("給与明細を生成中...");
    // 対象月: 2025-11, 2025-12, 2026-01, 2026-02
    const targetMonths = ["2025-11", "2025-12", "2026-01", "2026-02"];
    let totalPayroll = 0;

    for (let i = 0; i < EMPLOYEES.length; i++) {
      const empId = empIds[i];
      const emp = EMPLOYEES[i];

      for (const ym of targetMonths) {
        const monthly = monthlyData[i][ym];
        if (!monthly || monthly.days === 0) continue;

        const normalMins = monthly.workMins - monthly.overtimeMins;
        const normalWage = Math.floor((normalMins / 60) * emp.wage);
        const overtimeWage = Math.floor((monthly.overtimeMins / 60) * emp.wage * 1.25);
        const transportFee = emp.transport * monthly.days; // 日額×出勤日数
        const grossWage = normalWage + overtimeWage + transportFee;

        // 源泉徴収（簡易計算）
        const monthlyBase = normalWage + overtimeWage;
        const withholdingTax = calcWithholding(monthlyBase, emp.dependents);
        // 雇用保険
        const employmentIns = calcEmploymentInsurance(grossWage, emp.empIns);
        // 市県民税
        const residentTax = emp.residentTax;

        const totalDeduction = withholdingTax + employmentIns + residentTax;
        const netWage = grossWage - totalDeduction;

        const transportNote = `${monthly.days}日 × ¥${emp.transport.toLocaleString()}`;
        const withholdingNote = `令和7年分税額表 扶養${emp.dependents}人`;

        // 2025-11と2025-12は確定済み、2026-01と2026-02は未確定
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

    console.log("\n✅ ダミーデータ投入完了！");
    console.log(`  従業員: ${EMPLOYEES.length}名`);
    console.log(`  出退勤記録: ${totalAttendance}件`);
    console.log(`  給与明細: ${totalPayroll}件`);

  } finally {
    await conn.end();
  }
}

main().catch(err => {
  console.error("エラー:", err);
  process.exit(1);
});
