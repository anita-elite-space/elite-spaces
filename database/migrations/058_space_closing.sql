-- Owners can close a space for good (sold / no longer renting). Flow: owner asks (status 'closing': hidden from
-- search, no new bookings) -> admin approves (close_approved_at) -> 'closed' once the last upcoming booking is over.
-- The owner can cancel, and an admin can decline, before approval: the space goes back to status_before_close.
ALTER TABLE spaces
  MODIFY COLUMN status ENUM('draft', 'pending_review', 'verified', 'suspended', 'closing', 'closed') NOT NULL DEFAULT 'draft',
  ADD COLUMN close_reason ENUM('sold', 'not_renting', 'other') NULL AFTER review_note,
  ADD COLUMN close_note VARCHAR(500) NULL AFTER close_reason,
  ADD COLUMN close_requested_at DATETIME NULL AFTER close_note,
  ADD COLUMN close_approved_at DATETIME NULL AFTER close_requested_at,
  ADD COLUMN status_before_close ENUM('draft', 'pending_review', 'verified', 'suspended') NULL AFTER close_approved_at;

ALTER TABLE space_review_notes
  MODIFY COLUMN kind ENUM('submitted', 'sent_back', 'approved', 'note', 'suspended', 'unsuspended',
                          'close_requested', 'close_cancelled', 'close_approved', 'close_declined', 'closed') NOT NULL;
