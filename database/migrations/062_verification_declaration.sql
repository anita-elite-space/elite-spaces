-- The owner declares that all the documents they sent for verification are correct (required to send them).
ALTER TABLE space_verifications
  ADD COLUMN declared_at DATETIME NULL AFTER submitted_at;
