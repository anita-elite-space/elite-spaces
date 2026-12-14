-- Background verification (BG team = the existing property verification team, permission properties.verify):
-- owner sends for review ('pending_review' = with the BG team) -> BG team checks documents, site visit and every
-- space detail (read-only) -> sends back to the owner, or forward ('bg_approved' = waiting for final approval)
-- -> an admin approves and publishes, or sends it back to the owner or to the BG team.
ALTER TABLE spaces
  MODIFY COLUMN status ENUM('draft', 'pending_review', 'bg_approved', 'verified', 'suspended', 'closing', 'closed') NOT NULL DEFAULT 'draft',
  MODIFY COLUMN status_before_close ENUM('draft', 'pending_review', 'bg_approved', 'verified', 'suspended') NULL,
  ADD COLUMN bg_verified_by BIGINT UNSIGNED NULL AFTER status_before_close,
  ADD COLUMN bg_verified_at DATETIME NULL AFTER bg_verified_by,
  ADD CONSTRAINT fk_spaces_bg_verified_by FOREIGN KEY (bg_verified_by) REFERENCES users(id);

ALTER TABLE space_review_notes
  MODIFY COLUMN kind ENUM('submitted', 'sent_back', 'approved', 'note', 'suspended', 'unsuspended',
                          'close_requested', 'close_cancelled', 'close_approved', 'close_declined', 'closed',
                          'bg_approved', 'returned_to_bg') NOT NULL;
