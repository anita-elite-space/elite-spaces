-- "This event involves children" on enquiries, and "talent declined for safety" (no penalty) as an enquiry status.
ALTER TABLE talent_enquiries
  ADD COLUMN involves_minors TINYINT(1) NOT NULL DEFAULT 0 AFTER guests,
  MODIFY COLUMN status ENUM('new','contacted','closed','talent_declined') NOT NULL DEFAULT 'new';
