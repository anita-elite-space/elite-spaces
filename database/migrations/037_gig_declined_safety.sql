-- Talent may decline a gig for a safety reason at any time, with no penalty (rules section 21).
-- decline_reason is private to the talent and the safety team.
ALTER TABLE gig_applications
  MODIFY COLUMN status ENUM('applied','withdrawn','shortlisted','not_selected','declined_safety') NOT NULL DEFAULT 'applied',
  ADD COLUMN decline_reason VARCHAR(500) NULL AFTER status;
