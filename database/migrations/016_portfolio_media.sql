-- Phase 3a: watermarked portfolio photos and videos (rules sections 3 and 4).
-- source_key: the original upload, kept only until the watermarked video is made (then deleted).
-- sort_order: display order on the profile (the first approved photo is the cover).
ALTER TABLE talent_media
  ADD COLUMN source_key VARCHAR(255) NULL AFTER storage_key,
  ADD COLUMN width SMALLINT UNSIGNED NULL AFTER duration_seconds,
  ADD COLUMN height SMALLINT UNSIGNED NULL AFTER width,
  ADD COLUMN sort_order SMALLINT NOT NULL DEFAULT 0 AFTER height;
