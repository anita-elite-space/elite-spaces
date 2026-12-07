/**
 * npm run db:migrate
 * Applies new files from database/migrations to the main database (DB_NAME) and,
 * if it exists, to the local test database (DB_NAME + "_test"). Safe to run repeatedly.
 */
import 'dotenv/config';
import mysql from 'mysql2/promise';
import { applyMigrations, databaseExists } from './migrations';

async function main() {
  const dbName = process.env.DB_NAME ?? 'elite_spaces';
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD ?? '',
    multipleStatements: true,
    timezone: 'Z',
  });
  try {
    await conn.query("SET time_zone = '+00:00'");
    for (const db of [dbName, `${dbName}_test`]) {
      if (!(await databaseExists(conn, db))) {
        if (db === dbName) throw new Error(`Database ${db} does not exist. Run npm run db:load first (local only).`);
        continue;
      }
      const applied = await applyMigrations(conn, db);
      console.log(`${db}: ${applied.length ? `applied ${applied.join(', ')}` : 'up to date'}`);
    }
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('db:migrate failed:', err.code ?? '', err.message);
  process.exit(1);
});
