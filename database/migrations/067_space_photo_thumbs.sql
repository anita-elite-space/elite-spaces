-- Small card-size copies of space photos (480 px WebP) for search and lists, and the stored file type
-- (new photos are WebP; older ones stay JPEG). Existing photos get their thumbnail the first time it is asked for.
ALTER TABLE space_photos
  ADD COLUMN thumb_key VARCHAR(255) NULL AFTER storage_key,
  ADD COLUMN thumb_size_bytes INT UNSIGNED NULL AFTER thumb_key,
  ADD COLUMN mime_type VARCHAR(40) NOT NULL DEFAULT 'image/jpeg' AFTER thumb_key;
