-- "Space not ready / not clean" disputes. The customer reports it from 15 minutes before to 30 minutes after the
-- start (1-3 photos required); the owner may reply once; an admin upholds (full refund, owner gets nothing,
-- Razorpay fee charged to the owner), gives a partial refund, or rejects. Open disputes hold the booking out of payouts.
CREATE TABLE booking_disputes (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_id BIGINT UNSIGNED NOT NULL,
  renter_id BIGINT UNSIGNED NOT NULL,
  issue ENUM('not_clean', 'previous_group', 'no_access', 'equipment', 'other') NOT NULL,
  note TEXT NULL,
  owner_reply TEXT NULL,
  owner_replied_at DATETIME NULL,
  status ENUM('open', 'upheld', 'partial', 'rejected') NOT NULL DEFAULT 'open',
  refund_paise INT UNSIGNED NULL,
  decision_note VARCHAR(500) NULL,
  decided_by BIGINT UNSIGNED NULL,
  decided_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_dispute_booking (booking_id),
  FOREIGN KEY (booking_id) REFERENCES bookings(id),
  FOREIGN KEY (renter_id) REFERENCES users(id),
  FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_disputes_status (status, created_at)
) ENGINE=InnoDB;

CREATE TABLE booking_dispute_files (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  dispute_id BIGINT UNSIGNED NOT NULL,
  uploaded_by ENUM('customer', 'owner') NOT NULL,
  storage_key VARCHAR(255) NOT NULL,
  size_bytes INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (dispute_id) REFERENCES booking_disputes(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Owners accept the "Cleaning & readiness" terms when they send a space for review.
ALTER TABLE spaces
  ADD COLUMN owner_terms_version VARCHAR(20) NULL AFTER status_before_close,
  ADD COLUMN owner_terms_accepted_at DATETIME NULL AFTER owner_terms_version;
