-- Reviews after completed bookings: admins can hide one (with a reason, audited); hidden reviews are not shown
-- and do not count in the studio's star average (spaces.rating_avg / rating_count).
ALTER TABLE reviews
  ADD COLUMN hidden_at DATETIME NULL AFTER comment,
  ADD COLUMN hidden_reason VARCHAR(255) NULL AFTER hidden_at,
  ADD COLUMN hidden_by BIGINT UNSIGNED NULL AFTER hidden_reason,
  ADD INDEX idx_reviews_space (space_id, hidden_at, created_at);
