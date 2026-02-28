import { drizzle } from 'drizzle-orm/mysql2';
import { createPool } from 'mysql2';
import { attendanceRecords } from '../drizzle/schema';
import { eq, desc } from 'drizzle-orm';

async function main() {
  const pool = createPool({ uri: process.env.DATABASE_URL! });
  const db = drizzle(pool);

  const rows = await db.select()
    .from(attendanceRecords)
    .where(eq(attendanceRecords.employeeId, 60011))
    .orderBy(desc(attendanceRecords.checkIn))
    .limit(1);

  const r = rows[0];
  if (r) {
    const ci = r.checkIn;
    console.log('Drizzle checkIn type:', typeof ci, ci instanceof Date);
    console.log('Drizzle checkIn value:', ci);
    if (ci instanceof Date) {
      console.log('toISOString:', ci.toISOString());
      const jstMs = ci.getTime() + 9 * 60 * 60 * 1000;
      const jst = new Date(jstMs);
      console.log('JST:', jst.getUTCHours() + ':' + String(jst.getUTCMinutes()).padStart(2,'0'));
    } else {
      console.log('String value:', String(ci));
    }
  }
  process.exit(0);
}

main().catch(console.error);
