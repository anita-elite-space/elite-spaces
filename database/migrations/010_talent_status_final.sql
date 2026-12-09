-- Final status list (old values converted in 009). First name is now required.
ALTER TABLE talent_profiles
  MODIFY COLUMN status ENUM('draft','submitted','under_review','verified','rejected','changes_requested','suspended','blocked')
    NOT NULL DEFAULT 'draft',
  MODIFY COLUMN first_name VARCHAR(60) NOT NULL,
  DROP INDEX idx_talent_search,
  ADD INDEX idx_talent_search (status, badge, category, city);
