import mysql from 'mysql2/promise';
import { env } from './env';

export const pool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  timezone: 'Z', // store and read UTC; convert to Asia/Kolkata only for display
  connectionLimit: 10,
  decimalNumbers: true,
});

// `timezone: 'Z'` only affects how mysql2 converts JS Dates. Also make the MySQL session UTC,
// so CURRENT_TIMESTAMP / NOW() defaults are stored in UTC regardless of the server's time zone.
pool.on('connection', (conn) => {
  conn.query("SET time_zone = '+00:00'");
});

/** Run fn inside a transaction; rolls back on any error. */
export async function withTransaction<T>(fn: (conn: mysql.PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
