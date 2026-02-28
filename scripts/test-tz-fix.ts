import { drizzle } from 'drizzle-orm/mysql2';
import { createPool } from 'mysql2';
import { attendanceRecords } from '../drizzle/schema';
import { eq, desc } from 'drizzle-orm';

async function main() {
  // timezone: 'Z' あり
  const poolZ = createPool({ uri: process.env.DATABASE_URL!, timezone: 'Z' });
  const dbZ = drizzle(poolZ);
  const rowsZ = await dbZ.select().from(attendanceRecords).where(eq(attendanceRecords.employeeId, 90001)).orderBy(desc(attendanceRecords.checkIn)).limit(3);
  console.log("timezone:Z あり:");
  rowsZ.forEach(r => {
    const ci = r.checkIn instanceof Date ? r.checkIn.toISOString() : r.checkIn;
    const jstMs = r.checkIn instanceof Date ? r.checkIn.getTime() + 9*60*60*1000 : 0;
    const jst = new Date(jstMs);
    console.log(`  UTC=${ci} JST=${jst.getUTCHours()}:${String(jst.getUTCMinutes()).padStart(2,'0')}`);
  });

  // timezone: 'Z' なし（デフォルト）
  const poolDef = createPool({ uri: process.env.DATABASE_URL! });
  const dbDef = drizzle(poolDef);
  const rowsDef = await dbDef.select().from(attendanceRecords).where(eq(attendanceRecords.employeeId, 90001)).orderBy(desc(attendanceRecords.checkIn)).limit(3);
  console.log("timezone:Z なし（デフォルト）:");
  rowsDef.forEach(r => {
    const ci = r.checkIn instanceof Date ? r.checkIn.toISOString() : r.checkIn;
    const jstMs = r.checkIn instanceof Date ? r.checkIn.getTime() + 9*60*60*1000 : 0;
    const jst = new Date(jstMs);
    console.log(`  UTC=${ci} JST=${jst.getUTCHours()}:${String(jst.getUTCMinutes()).padStart(2,'0')}`);
  });

  process.exit(0);
}
main().catch(console.error);
