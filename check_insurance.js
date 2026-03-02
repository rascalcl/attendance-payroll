const { createPool } = require('mysql2/promise');

async function main() {
  const pool = createPool({ uri: process.env.DATABASE_URL, timezone: 'Z' });
  const conn = await pool.getConnection();
  
  // 社員情報（生年月日含む）
  const [employees] = await conn.query('SELECT id, name, birth_date FROM employees WHERE is_active = 1 LIMIT 5');
  console.log('=== 社員情報（生年月日） ===');
  employees.forEach(e => console.log(`  ${e.id}: ${e.name} - 生年月日: ${e.birth_date}`));
  
  // 社会保険設定
  const [socialIns] = await conn.query('SELECT * FROM employee_social_insurance_settings LIMIT 5');
  console.log('\n=== 社会保険設定 ===');
  if (socialIns.length === 0) {
    console.log('  設定なし');
  } else {
    socialIns.forEach(s => console.log(`  社員ID:${s.employee_id} 健保:${s.is_health_insurance_applicable} 厚年:${s.is_pension_applicable}`));
  }
  
  // 雇用保険設定
  const [empIns] = await conn.query('SELECT * FROM employee_employment_insurance_settings LIMIT 5');
  console.log('\n=== 雇用保険設定 ===');
  if (empIns.length === 0) {
    console.log('  設定なし');
  } else {
    empIns.forEach(e => console.log(`  社員ID:${e.employee_id} 適用:${e.is_applicable} 種別:${e.calculation_type} 料率:${e.rate}`));
  }
  
  // 源泉徴収設定
  const [taxSettings] = await conn.query('SELECT * FROM employee_tax_settings LIMIT 5');
  console.log('\n=== 源泉徴収設定 ===');
  if (taxSettings.length === 0) {
    console.log('  設定なし');
  } else {
    taxSettings.forEach(t => console.log(`  社員ID:${t.employee_id} 税表使用:${t.use_withholding_table} 扶養:${t.dependents}`));
  }
  
  // 給与設定（都道府県）
  const [payrollSettings] = await conn.query('SELECT * FROM payroll_settings LIMIT 1');
  console.log('\n=== 給与設定 ===');
  payrollSettings.forEach(p => console.log(`  締日:${p.closing_day} 都道府県:${p.prefecture}`));
  
  // 最新の給与明細（保険料確認）
  const [payroll] = await conn.query(`
    SELECT pr.employee_id, e.name, pr.year_month, pr.gross_wage, 
           pr.withholding_tax, pr.employment_insurance, pr.health_insurance, pr.pension_insurance,
           pr.total_deduction, pr.net_wage
    FROM payroll_records pr
    JOIN employees e ON pr.employee_id = e.id
    WHERE pr.year_month = '2026-02'
    ORDER BY e.name
    LIMIT 10
  `);
  console.log('\n=== 2026-02 給与明細（保険料） ===');
  if (payroll.length === 0) {
    console.log('  データなし');
  } else {
    payroll.forEach(p => {
      console.log(`  ${p.name}: 総支給=${p.gross_wage} 源泉=${p.withholding_tax} 雇用=${p.employment_insurance} 健保=${p.health_insurance} 厚年=${p.pension_insurance} 控除計=${p.total_deduction} 手取=${p.net_wage}`);
    });
  }
  
  conn.release();
  await pool.end();
}

main().catch(console.error);
