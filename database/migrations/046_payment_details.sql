-- Razorpay payments: the fee Razorpay charged (incl. GST, in paise) and when the payment was captured.
-- The fee is needed for refunds: it is deducted from the customer's refund, or charged to the studio's payout
-- when the refund is not the customer's fault. Elite Spaces never pays it.
ALTER TABLE payments
  ADD COLUMN fee_paise INT UNSIGNED NULL AFTER amount_paise,
  ADD COLUMN captured_at DATETIME NULL AFTER method,
  ADD INDEX idx_payments_booking (booking_id, status);
