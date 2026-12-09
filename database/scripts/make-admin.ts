/**
 * npm run make-admin -- +919876543210
 * Gives an existing user the admin role. Deliberately not an API endpoint: only someone with
 * access to the server or database can run it. The person must sign in once first so the user exists.
 */
import 'dotenv/config';
import mysql from 'mysql2/promise';

function normalizePhone(input: string): string | null {
  const s = input.replace(/[\s()-]/g, '');
  return /^(?:\+91|91|0)?[6-9]\d{9}$/.test(s) ? `+91${s.slice(-10)}` : null;
}

async function main() {
  const phone = normalizePhone(process.argv[2] ?? '');
  if (!phone) throw new Error('Usage: npm run make-admin -- +91XXXXXXXXXX');

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME,
    timezone: 'Z',
  });
  try {
    await conn.query("SET time_zone = '+00:00'");
    const [rows] = await conn.query<mysql.RowDataPacket[]>(
      'SELECT id, role FROM users WHERE phone = ? AND deleted_at IS NULL',
      [phone],
    );
    const user = rows[0];
    if (!user) throw new Error(`No user with phone ${phone}. Ask them to sign in to the app once, then run this again.`);
    // Run by someone with server/database access: grants full access, including managing other admins.
    const all = ['studios.manage', 'studios.review', 'areas.manage', 'owners.manage', 'talent.manage', 'admins.manage'];
    await conn.beginTransaction();
    await conn.execute("UPDATE users SET role = 'admin' WHERE id = ?", [user.id]);
    await conn.query('INSERT IGNORE INTO admin_permissions (user_id, permission) VALUES ?', [all.map((p) => [user.id, p])]);
    await conn.execute(
      "INSERT INTO audit_log (actor_id, action, entity, entity_id, meta) VALUES (NULL, 'make_admin', 'user', ?, JSON_OBJECT('previous_role', ?, 'via', 'cli'))",
      [user.id, user.role],
    );
    await conn.commit();
    console.log(
      user.role === 'admin'
        ? `User ${user.id} was already an admin; full permissions ensured.`
        : `User ${user.id} is now a super admin (was ${user.role}). They must sign in again for it to take effect.`,
    );
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('make-admin failed:', err.message);
  process.exit(1);
});
