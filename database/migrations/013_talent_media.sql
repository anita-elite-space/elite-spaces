-- Phase 3: files uploaded for a talent. One table for private verification files (ID, selfie, audition)
-- and, in step 3a, public portfolio photos/videos. `storage_key` points into the storage service
-- (local folder in development, Lightsail Object Storage in production). Files are never served directly:
-- private kinds only through admin endpoints with permission checks and an audit_log entry per view.
CREATE TABLE talent_media (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  talent_id BIGINT UNSIGNED NOT NULL,
  kind ENUM('id_front','id_back','selfie','audition','photo','video') NOT NULL,
  storage_key VARCHAR(255) NOT NULL UNIQUE,
  mime_type VARCHAR(60) NOT NULL,
  size_bytes INT UNSIGNED NOT NULL,
  duration_seconds SMALLINT UNSIGNED NULL,
  status ENUM('processing','pending','approved','rejected','failed','replaced') NOT NULL DEFAULT 'pending',
  review_note VARCHAR(500) NULL,
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  uploaded_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (talent_id) REFERENCES talent_profiles(id) ON DELETE CASCADE,
  INDEX idx_media_talent_kind (talent_id, kind, status)
) ENGINE=InnoDB;
