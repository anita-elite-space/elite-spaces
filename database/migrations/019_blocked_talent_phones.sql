-- Rules section 6: "A blocked talent cannot reapply". When a blocked talent deletes their account we keep only a
-- keyed one-way fingerprint (HMAC-SHA256 with a server secret) of their phone number, never the number itself,
-- so the same phone cannot create a new talent profile.
CREATE TABLE blocked_talent_phones (
  phone_hash CHAR(64) PRIMARY KEY,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
