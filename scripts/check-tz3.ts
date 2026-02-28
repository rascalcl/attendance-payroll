import { drizzle } from 'drizzle-orm/mysql2';
import { createPool } from 'mysql2';
import { attendanceRecords } from '../drizzle/schema';
import { eq, desc } from 'drizzle-orm';

async function test(label: string, pool: any) {
  const db = drizzle(pool);
  const rows = await db.select()
    .from(attendanceRecords)
    .where(eq(attendanceRecords.employeeId, 60011))
    .orderBy(desc(attendanceRecords.checkIn))
    .limit(1);
  const ci = rows[0]?.checkIn;
  if (ci instanceof Date) {
    const jstMs = ci.getTime() + 9 * 60 * 60 * 1000;
    const jst = new Date(jstMs);
    console.log(`${label}: iso=${ci.toISOString()} JST=${jst.getUTCHours()}:${String(jst.getUTCMinutes()).padStart(2,'0')}`);
  } else {
    console.log(`${label}: NOT Date, value=${ci}`);
  }
}

async function main() {
  const url = process.env.DATABASE_URL!;
  
  // パターン1: 現在の実装（文字列のみ）
  await test('string only', createPool({ uri: url }));
  
  // パターン2: timezone: 'Z' を createPool に渡す
  await test('createPool timezone:Z', createPool({ uri: url, timezone: 'Z' }));
  
  // パターン3: drizzle に connection オブジェクトで渡す
  await test('drizzle connection obj', createPool({ uri: url, timezone: 'Z' }));
  
  process.exit(0);
}
main().catch(console.error);
