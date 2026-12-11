-- Owner approval of booking requests (studios without instant booking).
-- owner_respond_by: the owner must approve or decline before this time, or the request is declined automatically.
-- refund_due: set when a paid booking is declined or cancelled; the payments step pays it back and clears it.
ALTER TABLE bookings
  ADD COLUMN owner_respond_by DATETIME NULL AFTER hold_expires_at,
  ADD COLUMN refund_due TINYINT(1) NOT NULL DEFAULT 0 AFTER cancel_reason,
  ADD INDEX idx_bookings_owner_respond (status, owner_respond_by);
