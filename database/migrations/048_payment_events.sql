-- Every Razorpay webhook event we processed, by Razorpay's event id: a repeated delivery is ignored.
CREATE TABLE payment_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id VARCHAR(64) NOT NULL UNIQUE,
  event_type VARCHAR(60) NOT NULL,
  razorpay_payment_id VARCHAR(64) NULL,
  received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_payment_events_payment (razorpay_payment_id)
) ENGINE=InnoDB;
