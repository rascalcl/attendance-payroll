/**
 * リアルデータ投入スクリプト v2
 * 実際のDBテーブル構造に合わせて修正
 */

import mysql from 'mysql2/promise';
import https from 'https';

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) { console.error('DATABASE_URL not set'); process.exit(1); }

const conn = await mysql.createConnection(dbUrl);
console.log('DB connected');
// JSTのまま保存するためセッションのタイムゾーンをJSTに設定
await conn.execute("SET time_zone = '+09:00'");
console.log('Session timezone set to JST (+09:00)');

// スプレッドシートCSV取得
async function fetchSheet(sheetId, sheetName) {
  return new Promise((resolve, reject) => {
    const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}`;
    let data = '';
    https.get(url, (res) => {
      res.on('data', c => data += c);
      res.on('end', () => resolve(data));
    }).on('error', reject);
  });
}

// CSVパース
function parseCSVLine(line) {
  const result = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (inQ && line[i+1] === '"') { cur += '"'; i++; } else inQ = !inQ; }
    else if (ch === ',' && !inQ) { result.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  result.push(cur.trim());
  return result;
}

function parseNum(s) {
  if (!s || s === '') return 0;
  return parseInt(s.replace(/,/g, ''), 10) || 0;
}

function parseYearMonth(s) {
  const m = s.match(/(\d{4})年(\d{1,2})月/);
  if (!m) return null;
  return { year: parseInt(m[1]), month: parseInt(m[2]) };
}

function parseMatrix(csv) {
  return csv.trim().split('\n').map(parseCSVLine);
}

const SHEET1_ID = '102V1pJqZjDXzmQj6NZ54WCoaKj-EsxSoFpcdf7MVj_0';
const SHEET2_ID = '1i_T1iJEX-VBRHadtrt7PZc6LIjGUSGUFe4Ecr6bCTww';

// 従業員マスタ（スプレッドシートの列インデックス）
const EMPLOYEES = [
  { colIdx: 2,  name: '奥野 勝彦',   email: 'japan9608@gmail.com',       breakMinutes: 60 },
  { colIdx: 3,  name: '川島 加奈江', email: 'kne2426@gmail.com',          breakMinutes: 60 },
  { colIdx: 4,  name: '木下 まゆみ', email: 'january.196711@gmail.com',   breakMinutes: 60 },
  { colIdx: 5,  name: '古哉 弘美',   email: 'kozai@rascal.co.jp',         breakMinutes: 60 },
  { colIdx: 6,  name: '津留 茉保',   email: 'ma.7373ho1@icloud.com',      breakMinutes: 60 },
  { colIdx: 7,  name: '福田 里香',   email: 'sasu25aya26@gmail.com',      breakMinutes: 60 },
  { colIdx: 8,  name: '山下 裕子',   email: 'kiricanjunji@gmail.com',     breakMinutes: 60 },
  { colIdx: 9,  name: '葉 淳如',     email: 'sana06288@gmail.com',        breakMinutes: 0  },
  { colIdx: 10, name: '吉濱美紀子',  email: 'mikikopyon@gmail.com',       breakMinutes: 0  },
  { colIdx: 11, name: '藤原 恵理',   email: 'huilitengyuan67@gmail.com',  breakMinutes: 60 },
];

// ===== STEP 1: 既存データ削除 =====
console.log('\n=== STEP 1: 既存データ削除 ===');

// 既存従業員（メールで特定）
const emails = EMPLOYEES.map(e => e.email);
const ep = emails.map(() => '?').join(',');
const [existingEmps] = await conn.execute(`SELECT id FROM employees WHERE email IN (${ep})`, emails);

// ダミーデータ（ID 30031〜30040）も含めて削除対象
const [dummyEmps] = await conn.execute(`SELECT id FROM employees WHERE id BETWEEN 30031 AND 30040`);
const allDelIds = [...existingEmps.map(e => e.id), ...dummyEmps.map(e => e.id)];

if (allDelIds.length > 0) {
  const dp = allDelIds.map(() => '?').join(',');
  await conn.execute(`DELETE FROM payroll_records WHERE employeeId IN (${dp})`, allDelIds);
  await conn.execute(`DELETE FROM attendance_records WHERE employeeId IN (${dp})`, allDelIds);
  await conn.execute(`DELETE FROM wage_histories WHERE employeeId IN (${dp})`, allDelIds);
  await conn.execute(`DELETE FROM payroll_adjustments WHERE employeeId IN (${dp})`, allDelIds);
  // v1.14で追加した控除設定テーブル
  try { await conn.execute(`DELETE FROM employee_tax_settings WHERE employeeId IN (${dp})`, allDelIds); } catch(e) {}
  try { await conn.execute(`DELETE FROM transportation_settings WHERE employeeId IN (${dp})`, allDelIds); } catch(e) {}
  try { await conn.execute(`DELETE FROM emp_resident_tax WHERE employeeId IN (${dp})`, allDelIds); } catch(e) {}
  try { await conn.execute(`DELETE FROM emp_emp_insurance WHERE employeeId IN (${dp})`, allDelIds); } catch(e) {}
  await conn.execute(`DELETE FROM employees WHERE id IN (${dp})`, allDelIds);
  console.log(`  ${allDelIds.length}名の既存データを削除`);
}

// ===== STEP 2: スプレッドシートデータ取得 =====
console.log('\n=== STEP 2: スプレッドシートデータ取得 ===');

const [wageCSV, transportCSV, dependentCSV, residentTaxCSV, attendanceCSV] = await Promise.all([
  fetchSheet(SHEET1_ID, '計算マスタ時給'),
  fetchSheet(SHEET1_ID, '計算マスタ交通費'),
  fetchSheet(SHEET1_ID, '計算マスタ扶養'),
  fetchSheet(SHEET1_ID, '計算マスタ市県民税'),
  fetchSheet(SHEET2_ID, '出退勤記録'),
]);

const wageMatrix      = parseMatrix(wageCSV);
const transportMatrix = parseMatrix(transportCSV);
const dependentMatrix = parseMatrix(dependentCSV);
const residentMatrix  = parseMatrix(residentTaxCSV);
const attendanceRows  = parseMatrix(attendanceCSV);

console.log(`  時給: ${wageMatrix.length-1}行, 交通費: ${transportMatrix.length-1}行, 扶養: ${dependentMatrix.length-1}行`);
console.log(`  市県民税: ${residentMatrix.length-1}行, 出退勤: ${attendanceRows.length-1}件`);

// ===== STEP 3: 従業員登録 =====
console.log('\n=== STEP 3: 従業員登録 ===');

// 各従業員の最後に有効な値（0でない最後の行）を取得するヘルパー
function getLastValidValue(matrix, colIdx) {
  for (let i = matrix.length - 1; i >= 1; i--) {
    const v = parseNum(matrix[i][colIdx]);
    if (v > 0) return v;
  }
  return 0;
}
// 最新月の交通費・扶養・市県民税を取得（最後の行）
const lastTransRow     = transportMatrix[transportMatrix.length - 1];
const lastDepRow       = dependentMatrix[dependentMatrix.length - 1];
const lastResidentRow  = residentMatrix[residentMatrix.length - 1];

const empIdMap = {}; // email -> id

for (const emp of EMPLOYEES) {
  const hourlyWage      = getLastValidValue(wageMatrix, emp.colIdx);
  const transportFee    = parseNum(lastTransRow[emp.colIdx]);
  const dependents      = parseNum(lastDepRow[emp.colIdx]);
  const residentTax     = parseNum(lastResidentRow[emp.colIdx]);
  
  const empCode = 'EMP' + String(EMPLOYEES.indexOf(emp) + 1).padStart(3, '0');
  const [result] = await conn.execute(
    `INSERT INTO employees (employeeCode, name, email, department, position, hourlyWage, transportationFee, residentTax, isActive, createdAt, updatedAt)
     VALUES (?, ?, ?, '洗濯工房ラスカル', 'スタッフ', ?, ?, ?, 1, NOW(), NOW())`,
    [empCode, emp.name, emp.email, hourlyWage, transportFee, residentTax]
  );
  empIdMap[emp.email] = result.insertId;
  console.log(`  ${emp.name}: 時給${hourlyWage}円 交通費${transportFee}円 扶養${dependents}人 市県民税${residentTax}円`);
}

// ===== STEP 4: 時給履歴登録 =====
console.log('\n=== STEP 4: 時給履歴登録 ===');

let wageCount = 0;
// 月ごとの時給変化を記録
for (const emp of EMPLOYEES) {
  const empId = empIdMap[emp.email];
  let prevWage = -1;
  
  for (let rowIdx = 1; rowIdx < wageMatrix.length; rowIdx++) {
    const row = wageMatrix[rowIdx];
    const ym = parseYearMonth(row[1]);
    if (!ym) continue;
    
    const wage = parseNum(row[emp.colIdx]);
    if (wage <= 0) continue;
    if (wage === prevWage) continue; // 変化なし
    
    const effectiveDate = `${ym.year}-${String(ym.month).padStart(2, '0')}-01`;
    await conn.execute(
      `INSERT INTO wage_histories (employeeId, wageType, hourlyWage, overtimeWageRate, effectiveFrom, note, createdAt)
       VALUES (?, 'hourly', ?, 1.25, ?, ?, NOW())`,
      [empId, wage, effectiveDate, `${ym.year}年${ym.month}月〜`]
    );
    wageCount++;
    prevWage = wage;
  }
}
console.log(`  時給履歴 ${wageCount}件登録`);

// ===== STEP 5: 出退勤記録登録 =====
console.log('\n=== STEP 5: 出退勤記録登録 ===');

// emailから従業員IDへのマッピング
const emailToId = {};
for (const emp of EMPLOYEES) {
  emailToId[emp.email.toLowerCase()] = { id: empIdMap[emp.email], breakMinutes: emp.breakMinutes };
}

// 日時パース: "2024/10/29 7:48:09" → MySQL datetime文字列（JST直接）
// Dateオブジェクトを経由せず文字列として直接変換（タイムゾーン変換を回避）
function parseDateTime(s) {
  const m = s.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2}):?(\d{2})?/);
  if (!m) return null;
  // MySQL datetime文字列として直接返す（JST値をそのまま保存）
  return [
    m[1] + '-' + m[2].padStart(2,'0') + '-' + m[3].padStart(2,'0'),
    m[4].padStart(2,'0') + ':' + m[5].padStart(2,'0') + ':' + (m[6]||'00').padStart(2,'0')
  ].join(' ');
}

function toMySQLDatetime(d) {
  // parseDateTime が文字列を返すようになったため、そのまま返す
  return d;
}

// 労働時間計算用（文字列から分数を計算）
function calcWorkMinutes(checkInStr, checkOutStr) {
  const toMs = s => {
    const [date, time] = s.split(' ');
    const [y,mo,d] = date.split('-').map(Number);
    const [h,mi,sec] = time.split(':').map(Number);
    return new Date(y, mo-1, d, h, mi, sec||0).getTime();
  };
  return Math.round((toMs(checkOutStr) - toMs(checkInStr)) / 60000);
}

let attendanceCount = 0, skipped = 0;
const BATCH = 100;
const validRows = [];

for (let i = 1; i < attendanceRows.length; i++) {
  const row = attendanceRows[i];
  if (row.length < 4) { skipped++; continue; }
  
  const email = row[0].toLowerCase();
  const empInfo = emailToId[email];
  if (!empInfo) { skipped++; continue; }
  
  const checkIn  = parseDateTime(row[2]);
  const checkOut = parseDateTime(row[3]);
  if (!checkIn || !checkOut) { skipped++; continue; }
  
  // スプレッドシートの休憩列（row[4]）を優先、なければ従業員デフォルト
  const breakMins = row[4] !== undefined && row[4] !== '' ? parseNum(row[4]) : empInfo.breakMinutes;
  const totalMins = calcWorkMinutes(checkIn, checkOut);
  const workMins  = Math.max(0, totalMins - breakMins);
  
  validRows.push([empInfo.id, toMySQLDatetime(checkIn), toMySQLDatetime(checkOut), breakMins, workMins]);
}

// バッチINSERT
for (let i = 0; i < validRows.length; i += BATCH) {
  const batch = validRows.slice(i, i + BATCH);
  const ph = batch.map(() => '(?, ?, ?, ?, ?, NOW(), NOW())').join(',');
  const vals = batch.flat();
  await conn.execute(
    `INSERT INTO attendance_records (employeeId, checkIn, checkOut, breakMinutes, workMinutes, createdAt, updatedAt) VALUES ${ph}`,
    vals
  );
  attendanceCount += batch.length;
  process.stdout.write(`\r  出退勤記録 ${attendanceCount}/${validRows.length}件...`);
}
console.log(`\n  出退勤記録 ${attendanceCount}件登録（スキップ: ${skipped}件）`);

// ===== 完了 =====
await conn.end();
console.log('\n=== 完了 ===');
console.log(`従業員: ${EMPLOYEES.length}名`);
console.log(`時給履歴: ${wageCount}件`);
console.log(`出退勤記録: ${attendanceCount}件`);
