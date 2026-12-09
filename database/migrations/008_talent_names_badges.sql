-- Elite Talent rules: public name is stage name + first name only (full legal name `name` becomes admin-only),
-- verification badges, the review status flow, and the reason for the latest status/badge decision.
-- The status list temporarily keeps the old values (published, hidden) so 009 can convert existing rows.
ALTER TABLE talent_profiles
  ADD COLUMN stage_name VARCHAR(80) NULL AFTER name,
  ADD COLUMN first_name VARCHAR(60) NULL AFTER stage_name,
  ADD COLUMN badge ENUM('basic','id_verified','pro','elite') NOT NULL DEFAULT 'basic' AFTER status,
  ADD COLUMN status_reason VARCHAR(500) NULL AFTER badge,
  MODIFY COLUMN status ENUM('draft','submitted','under_review','verified','rejected','changes_requested','suspended','blocked','published','hidden')
    NOT NULL DEFAULT 'draft';
