-- Customers can move a confirmed booking (same space, same length, same price) up to 24 hours before it starts,
-- to a time within 7 days of the original date, at most twice. Instant-booking spaces: moved at once.
-- Spaces where the owner approves requests: the new time is held ('pending') until the owner approves or declines
-- (no answer within 24 hours = declined); the booking keeps its old time until then.
ALTER TABLE bookings
  ADD COLUMN reschedule_count TINYINT UNSIGNED NOT NULL DEFAULT 0;

CREATE TABLE booking_reschedules (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_id BIGINT UNSIGNED NOT NULL,
  old_starts_at DATETIME NOT NULL,
  old_ends_at DATETIME NOT NULL,
  new_starts_at DATETIME NOT NULL,
  new_ends_at DATETIME NOT NULL,
  status ENUM('pending', 'approved', 'declined', 'expired', 'cancelled') NOT NULL,
  respond_by DATETIME NULL,
  requested_by BIGINT UNSIGNED NULL,
  decided_by BIGINT UNSIGNED NULL,
  decline_reason VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at DATETIME NULL,
  INDEX idx_reschedules_booking (booking_id, status),
  INDEX idx_reschedules_due (status, respond_by),
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
  FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
