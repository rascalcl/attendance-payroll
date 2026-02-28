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
    console.log(`${label}: ${ci.toISOString()} => JST ${jst.getUTCHours()}:${String(jst.getUTCMinutes()).padStart(2,'0')}`);
  }
}

async function main() {
  const url = process.env.DATABASE_URL!;
  
  // パターン1: URI文字列のみ（現在の実装）
  await test('uri only', createPool({ uri: url }));
  
  // パターン2: timezone: 'Z'
  await test('timezone Z', createPool({ uri: url, timezone: 'Z' }));
  
  // パターン3: timezone: '+00:00'
  await test('timezone +00:00', createPool({ uri: url, timezone: '+00:00' }));
  
  process.exit(0);
}
main().catch(console.error);
