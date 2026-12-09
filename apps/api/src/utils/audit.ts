import type { Pool, PoolConnection } from 'mysql2/promise';

/** Records who changed what. Call inside the same transaction as the change (or with the pool for read-only events). */
export async function audit(
  conn: PoolConnection | Pool,
  actorId: number | null,
  action: string,
  entity: string,
  entityId: number | null,
  meta?: Record<string, unknown>,
): Promise<void> {
  await conn.execute('INSERT INTO audit_log (actor_id, action, entity, entity_id, meta) VALUES (?, ?, ?, ?, ?)', [
    actorId,
    action,
    entity,
    entityId,
    meta ? JSON.stringify(meta) : null,
  ]);
}
