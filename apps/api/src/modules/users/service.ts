// Business logic for users. Keep SQL here, not in routes.
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { HttpError } from '../../middleware/error';
import type { Role } from '../../middleware/auth';

export interface Me {
  id: number;
  phone: string;
  name: string | null;
  email: string | null;
  role: Role;
  language: 'en' | 'hi' | 'mr';
  createdAt: Date;
}

export async function getMe(userId: number): Promise<Me> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, phone, name, email, role, language, created_at
       FROM users
      WHERE id = ? AND is_active = 1 AND deleted_at IS NULL`,
    [userId],
  );
  const u = rows[0];
  if (!u) throw new HttpError(401, 'Sign in required', 'unauthorized');
  return {
    id: Number(u.id),
    phone: u.phone,
    name: u.name,
    email: u.email,
    role: u.role,
    language: u.language,
    createdAt: u.created_at,
  };
}
