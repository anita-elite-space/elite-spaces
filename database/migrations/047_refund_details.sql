-- Refunds: one per payment. amount_paise is what the customer gets back; fee_paise is Razorpay's fee and
-- fee_charged_to says who pays it (the customer: taken off the refund; the owner: off their next payout).
-- The refund job sends pending refunds to Razorpay and retries safely (attempts, last_error).
ALTER TABLE refunds
  ADD COLUMN booking_id BIGINT UNSIGNED NULL AFTER payment_id,
  ADD COLUMN fee_paise INT UNSIGNED NOT NULL DEFAULT 0 AFTER amount_paise,
  ADD COLUMN fee_charged_to ENUM('customer', 'owner') NOT NULL DEFAULT 'customer' AFTER fee_paise,
  ADD COLUMN requested_by ENUM('renter', 'owner', 'admin', 'system') NOT NULL DEFAULT 'system' AFTER fee_charged_to,
  ADD COLUMN actor_id BIGINT UNSIGNED NULL AFTER requested_by,
  ADD COLUMN attempts SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER status,
  ADD COLUMN last_error VARCHAR(255) NULL AFTER attempts,
  ADD COLUMN processed_at DATETIME NULL AFTER last_error,
  ADD UNIQUE KEY uq_refunds_payment (payment_id),
  ADD INDEX idx_refunds_status (status, created_at),
  ADD CONSTRAINT fk_refunds_booking FOREIGN KEY (booking_id) REFERENCES bookings(id);
