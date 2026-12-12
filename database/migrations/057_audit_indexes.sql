-- Faster Audit log and Activity pages (filter by person and by time). Audit entries are kept forever (decision 2026-12-12).
ALTER TABLE audit_log
  ADD INDEX idx_audit_actor (actor_id, id),
  ADD INDEX idx_audit_time (created_at);
