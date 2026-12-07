-- Reason shown to the owner when an admin rejects a listing (back to draft).
ALTER TABLE spaces ADD COLUMN review_note VARCHAR(500) NULL AFTER status;
