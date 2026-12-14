-- Refundable security deposit (decisions 2026-12-12): each space has a deposit (Rs 1,000 by default, admins can
-- change it per space, 0 allowed). It is paid with the booking, never counted as earnings, and refunded:
-- at once when a booking is cancelled; otherwise 48 h after the end when no damage is reported; after a damage
-- decision minus what was kept for the owner. Razorpay's fee on the deposit part comes off the deposit refund.
ALTER TABLE spaces ADD COLUMN deposit_paise INT UNSIGNED NOT NULL DEFAULT 100000 AFTER price_per_hour_paise;
ALTER TABLE bookings
  ADD COLUMN deposit_paise INT UNSIGNED NOT NULL DEFAULT 0 AFTER commission_paise,
  ADD COLUMN deposit_settled_at DATETIME NULL AFTER deposit_paise;
ALTER TABLE payments ADD COLUMN deposit_paise INT UNSIGNED NOT NULL DEFAULT 0 AFTER amount_paise;

-- A payment can now have two refunds: the booking price and the deposit (each at most once).
ALTER TABLE refunds
  ADD COLUMN purpose ENUM('booking', 'deposit') NOT NULL DEFAULT 'booking' AFTER booking_id,
  ADD UNIQUE KEY uq_refunds_payment_purpose (payment_id, purpose);
ALTER TABLE refunds DROP INDEX uq_refunds_payment;

-- Damage decided against a deposit: what was kept for the owner, and any payment link for damage above the deposit.
ALTER TABLE damage_claims
  ADD COLUMN deposit_used_paise INT UNSIGNED NULL AFTER decided_amount_paise,
  ADD COLUMN link_amount_paise INT UNSIGNED NULL AFTER deposit_used_paise;
