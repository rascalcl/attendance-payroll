import { calculatePayrollFromAttendance, upsertPayrollRecord, getAllEmployees } from '../server/db';

async function main() {
  const employees = await getAllEmployees();
  console.log(`従業員数: ${employees.length}`);
  
  // 2024年11月〜2026年2月の15ヶ月分
  const yearMonths = [
    '2024-11', '2024-12',
    '2025-01', '2025-02', '2025-03', '2025-04', '2025-05', '2025-06',
    '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12',
    '2026-01', '2026-02'
  ];
  
  let successCount = 0;
  let skipCount = 0;
  
  for (const yearMonth of yearMonths) {
    for (const emp of employees) {
      const result = await calculatePayrollFromAttendance(emp.id, yearMonth);
      if (result && (result.workDays ?? 0) > 0) {
        await upsertPayrollRecord(result);
        successCount++;
        console.log(`✓ ${yearMonth} ${emp.name} 勤務日数:${result.workDays} 総支給:${result.grossWage}`);
      } else {
        skipCount++;
      }
    }
  }
  
  console.log(`\n完了: 成功=${successCount}件, スキップ=${skipCount}件`);
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
