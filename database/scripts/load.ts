/**
 * Loads database/schema.sql (+ seeds) into MySQL. Reads connection settings from apps/api/.env.
 *
 *   npm run db:load            create elite_spaces (schema + seed) if it does not exist yet,
 *                              and (re)create elite_spaces_test (schema only)
 *   npm run db:load -- --reset drop and recreate elite_spaces too (DELETES all local dev data)
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { applyMigrations } from './migrations';

const DEV_DB = process.env.DB_NAME ?? 'elite_spaces';
const TEST_DB = process.env.DB_NAME_TEST ?? `${DEV_DB}_test`;
const reset = process.argv.includes('--reset');
const dbDir = path.resolve(__dirname, '..');

/** schema.sql and seed.sql hard-code `elite_spaces`; point them at the target database. */
function readSql(file: string, dbName: string): string {
  const sql = fs.readFileSync(path.join(dbDir, file), 'utf8');
  return sql.replace(/\belite_spaces\b/g, dbName);
}

async function tableNames(conn: mysql.Connection, dbName: string): Promise<string[]> {
  const [rows] = await conn.query<mysql.RowDataPacket[]>(
    'SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ? ORDER BY table_name',
    [dbName],
  );
  return rows.map((r) => String(r.name));
}

async function main() {
  // This script DROPS databases. It must never run against a server database.
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to run db:load with NODE_ENV=production');
  const host = process.env.DB_HOST ?? '127.0.0.1';
  if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
    throw new Error(`Refusing to run db:load against non-local host "${host}". Use db:migrate on servers.`);
  }
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD ?? '',
    multipleStatements: true, // only this trusted local script; the API pool never enables it
    timezone: 'Z',
  });
  try {
    await conn.query("SET time_zone = '+00:00'"); // CURRENT_TIMESTAMP defaults in seeds must be UTC
    const [[version]] = await conn.query<mysql.RowDataPacket[]>('SELECT VERSION() AS v');
    console.log(`Connected to MySQL ${version.v}`);

    // Dev database: never drop existing data unless --reset is passed.
    const devTables = await tableNames(conn, DEV_DB);
    if (devTables.length > 0 && !reset) {
      console.log(`${DEV_DB} already has ${devTables.length} tables; skipping (use --reset to recreate).`);
    } else {
      await conn.query(`DROP DATABASE IF EXISTS \`${DEV_DB}\``);
      await conn.query(readSql('schema.sql', DEV_DB));
      const applied = await applyMigrations(conn, DEV_DB);
      await conn.query(readSql('seeds/seed.sql', DEV_DB));
      console.log(`${DEV_DB}: schema, ${applied.length} migration(s) and seed loaded.`);
    }

    // Test database: always recreated from schema only; tests insert their own rows.
    await conn.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``);
    await conn.query(readSql('schema.sql', TEST_DB));
    const testApplied = await applyMigrations(conn, TEST_DB);
    console.log(`${TEST_DB}: schema and ${testApplied.length} migration(s) loaded.`);

    for (const db of [DEV_DB, TEST_DB]) {
      const tables = await tableNames(conn, db);
      console.log(`\n${db} (${tables.length} tables): ${tables.join(', ')}`);
    }
    const [[counts]] = await conn.query<mysql.RowDataPacket[]>(
      `SELECT (SELECT COUNT(*) FROM \`${DEV_DB}\`.users) AS users,
              (SELECT COUNT(*) FROM \`${DEV_DB}\`.spaces) AS spaces,
              (SELECT COUNT(*) FROM \`${DEV_DB}\`.availability_rules) AS availability_rules`,
    );
    console.log(`\nSeed rows in ${DEV_DB}:`, counts);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('db:load failed:', err.code ?? '', err.message);
  process.exit(1);
});
