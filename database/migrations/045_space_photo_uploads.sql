-- Studio photos uploaded by owners and admins (no more pasted links). The file is in private storage
-- (local folder in development, Lightsail Object Storage in production) and served through the API:
-- url becomes "/spaces/photos/<id>". Photos added earlier as links keep storage_key NULL.
ALTER TABLE space_photos
  ADD COLUMN storage_key VARCHAR(200) NULL AFTER url,
  ADD COLUMN size_bytes INT UNSIGNED NULL AFTER storage_key,
  ADD COLUMN uploaded_by BIGINT UNSIGNED NULL AFTER size_bytes,
  ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP AFTER sort_order;
