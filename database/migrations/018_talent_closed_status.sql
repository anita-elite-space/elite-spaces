-- A talent profile whose account was deleted. Its personal data and files are removed; the row stays
-- (anonymised) because past enquiries and bookings refer to it.
ALTER TABLE talent_profiles
  MODIFY COLUMN status ENUM('draft','submitted','under_review','verified','rejected','changes_requested','suspended','blocked','closed')
    NOT NULL DEFAULT 'draft';
