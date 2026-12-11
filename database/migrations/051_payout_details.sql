-- Weekly owner payouts (Monday-Sunday, India time): net = gross - commission - Razorpay fees charged to the studio.
-- All amounts in paise. Owners only ever see net_paise and booking_count (never the customer price).
ALTER TABLE payouts
  ADD COLUMN booking_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER period_end,
  ADD COLUMN fees_paise BIGINT NOT NULL DEFAULT 0 AFTER commission_paise,
  ADD COLUMN paid_by BIGINT UNSIGNED NULL AFTER paid_at,
  ADD COLUMN calculated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP AFTER bank_reference;
