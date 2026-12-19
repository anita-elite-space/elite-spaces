/**
 * npm run import-pincodes -- path/to/pincode-directory.csv
 * Loads the official India Post "All India Pincode Directory" (CSV from data.gov.in) into the pincodes table, so a
 * pincode anywhere in India fills in its city. Safe to run again (existing pincodes are updated). Areas and their
 * pincode links (Admin → Areas) are not changed. Run by someone with server/database access.
 */
import 'dotenv/config';
import fs from 'node:fs';
import mysql from 'mysql2/promise';
import { pincodeRowsFromCsv } from '../../apps/api/src/utils/pincodeImport';

async function main() {
  const file = process.argv[2];
  if (!file || !fs.existsSync(file)) throw new Error('Usage: npm run import-pincodes -- path/to/pincode-directory.csv');
  const rows = pincodeRowsFromCsv(fs.readFileSync(file, 'utf8'));
  console.log(`Read ${rows.length} pincodes from ${file}.`);

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME,
  });
  try {
    await conn.beginTransaction();
    for (let i = 0; i < rows.length; i += 1000) {
      const batch = rows.slice(i, i + 1000).map((r) => [r.pincode, r.city, r.district, r.state, r.postOffices]);
      await conn.query(
        `INSERT INTO pincodes (pincode, city, district, state, post_offices) VALUES ?
         ON DUPLICATE KEY UPDATE city = VALUES(city), district = VALUES(district), state = VALUES(state), post_offices = VALUES(post_offices)`,
        [batch],
      );
    }
    await conn.execute(
      "INSERT INTO audit_log (actor_id, action, entity, entity_id, meta) VALUES (NULL, 'pincodes_import', 'pincodes', NULL, JSON_OBJECT('count', ?, 'via', 'cli'))",
      [rows.length],
    );
    await conn.commit();
    const [[total]] = (await conn.query('SELECT COUNT(*) AS n FROM pincodes')) as unknown as [[{ n: number }]];
    console.log(`Done. The pincodes table now has ${total.n} pincodes.`);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
