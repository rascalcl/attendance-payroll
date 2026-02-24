/**
 * 源泉徴収税額表（令和7年分）をDBにシードするスクリプト
 * 実行: node seed-withholding-tax.mjs
 */
import { createConnection } from "mysql2/promise";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import * as dotenv from "dotenv";

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, ".env") });

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const data = JSON.parse(
  readFileSync(join(__dirname, "../withholding_tax_r7.json"), "utf-8")
);

async function seed() {
  const conn = await createConnection(DATABASE_URL);

  try {
    // 既存データを削除（令和7年分）
    await conn.execute(
      "DELETE FROM withholding_tax_table WHERE fiscalYear = 2025"
    );
    console.log("Cleared existing 2025 data");

    // バッチ挿入
    const values = data.map((row) => [
      "monthly",
      row.minWage,
      row.maxWage,
      row.dependents0,
      row.dependents1,
      row.dependents2,
      row.dependents3,
      row.dependents4,
      row.dependents5,
      row.dependents6,
      row.dependents7plus,
      row.fiscalYear,
    ]);

    const placeholders = values.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ");
    const flatValues = values.flat();

    await conn.execute(
      `INSERT INTO withholding_tax_table 
       (tableType, minWage, maxWage, dependents0, dependents1, dependents2, dependents3, dependents4, dependents5, dependents6, dependents7plus, fiscalYear)
       VALUES ${placeholders}`,
      flatValues
    );

    console.log(`Inserted ${values.length} rows`);
  } finally {
    await conn.end();
  }
}

seed().then(() => {
  console.log("Done!");
  process.exit(0);
}).catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
