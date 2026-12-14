-- Damage claims (decisions 2026-12-12). Everything goes through Elite Spaces: the owner reports to our team
-- (within 24 h of the end, up to Rs 25,000, 1-5 photos + optional bill); our team screens it and forwards
-- only chosen photos and its own message to the customer; the customer accepts or disputes within 48 h (the owner
-- never sees the reply); our team decides; the customer pays a Razorpay payment link (no new bookings until paid);
-- the paid amount reaches the owner in the weekly payout. Owners and customers never see each other's details.
CREATE TABLE damage_claims (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_id BIGINT UNSIGNED NOT NULL,
  owner_id BIGINT UNSIGNED NOT NULL,
  renter_id BIGINT UNSIGNED NOT NULL,
  description TEXT NULL,
  amount_claimed_paise INT UNSIGNED NOT NULL,
  status ENUM('with_team', 'with_customer', 'accepted', 'disputed', 'rejected', 'not_liable', 'liable', 'paid') NOT NULL DEFAULT 'with_team',
  team_message TEXT NULL,
  forwarded_at DATETIME NULL,
  response_due_at DATETIME NULL,
  customer_response ENUM('accept', 'dispute') NULL,
  customer_note TEXT NULL,
  responded_at DATETIME NULL,
  decided_amount_paise INT UNSIGNED NULL,
  decision_note VARCHAR(500) NULL,
  decided_by BIGINT UNSIGNED NULL,
  decided_at DATETIME NULL,
  payment_link_id VARCHAR(64) NULL,
  payment_link_url VARCHAR(255) NULL,
  razorpay_payment_id VARCHAR(64) NULL,
  paid_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_damage_booking (booking_id),
  UNIQUE KEY uq_damage_link (payment_link_id),
  FOREIGN KEY (booking_id) REFERENCES bookings(id),
  FOREIGN KEY (owner_id) REFERENCES users(id),
  FOREIGN KEY (renter_id) REFERENCES users(id),
  FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_damage_status (status, created_at),
  INDEX idx_damage_renter (renter_id, status)
) ENGINE=InnoDB;

CREATE TABLE damage_claim_files (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  claim_id BIGINT UNSIGNED NOT NULL,
  uploaded_by ENUM('owner', 'customer') NOT NULL,
  kind ENUM('photo', 'bill') NOT NULL DEFAULT 'photo',
  storage_key VARCHAR(255) NOT NULL,
  mime_type VARCHAR(40) NOT NULL,
  size_bytes INT UNSIGNED NOT NULL,
  -- Owner files are shown to the customer only when our team ticks them while forwarding.
  shared_with_customer TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (claim_id) REFERENCES damage_claims(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Customer check-in photos (optional, first 30 minutes): only our team sees them.
CREATE TABLE booking_checkin_files (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_id BIGINT UNSIGNED NOT NULL,
  storage_key VARCHAR(255) NOT NULL,
  size_bytes INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (booking_id) REFERENCES bookings(id),
  INDEX idx_checkin_booking (booking_id)
) ENGINE=InnoDB;

-- "I'm responsible for any damage during my booking", ticked before holding a slot.
ALTER TABLE bookings ADD COLUMN damage_terms_accepted_at DATETIME NULL AFTER refund_due;
-- Paid damage compensation, added to the owner's weekly payout.
ALTER TABLE payouts ADD COLUMN damage_paise BIGINT NOT NULL DEFAULT 0 AFTER fees_paise;
