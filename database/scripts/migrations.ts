/**
 * Applies database/migrations/*.sql in file-name order, each exactly once per database.
 * Applied files are recorded in schema_migrations. Name new files 002_xxx.sql, 003_xxx.sql, ...
 * Note: MySQL commits DDL (ALTER/CREATE) immediately, so keep one change per file.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Connection, RowDataPacket } from 'mysql2/promise';

const migrationsDir = path.resolve(__dirname, '..', 'migrations');

export function migrationFiles(): string[] {
  return fs.readdirSync(migrationsDir).filter((f) => /^\d{3}_[a-z0-9_]+\.sql$/.test(f)).sort();
}

/** `conn` must have multipleStatements enabled. Returns the files applied in this run. */
export async function applyMigrations(conn: Connection, dbName: string): Promise<string[]> {
  await conn.query(`USE \`${dbName}\``);
  await conn.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name VARCHAR(190) PRIMARY KEY,
       applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
     ) ENGINE=InnoDB`,
  );
  const [rows] = await conn.query<RowDataPacket[]>('SELECT name FROM schema_migrations');
  const done = new Set(rows.map((r) => String(r.name)));
  const applied: string[] = [];
  for (const file of migrationFiles()) {
    if (done.has(file)) continue;
    await conn.query(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
    await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
    applied.push(file);
  }
  return applied;
}

export async function databaseExists(conn: Connection, dbName: string): Promise<boolean> {
  const [rows] = await conn.query<RowDataPacket[]>('SELECT 1 FROM information_schema.schemata WHERE schema_name = ?', [dbName]);
  return rows.length > 0;
}
