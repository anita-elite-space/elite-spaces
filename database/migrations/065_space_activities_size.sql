-- A space can suit several activities (ticked by the owner), plus a new "events" activity for halls
-- (weddings, birthdays, parties). space_type stays as the main activity (the first one ticked).
-- Also the space's floor area (sq ft) and how many people it seats; both are needed before "Send for review".
ALTER TABLE spaces
  MODIFY COLUMN space_type ENUM('dance','music','podcast','photo','fitness','workshop','events','other') NOT NULL,
  ADD COLUMN activities SET('dance','music','podcast','photo','fitness','workshop','events','other') NOT NULL DEFAULT '' AFTER space_type,
  ADD COLUMN area_sqft INT UNSIGNED NULL AFTER activities,
  ADD COLUMN capacity SMALLINT UNSIGNED NULL AFTER area_sqft;

UPDATE spaces SET activities = space_type WHERE activities = '';
