-- Fuller enquiry details (rules section 8): time, venue, duration, guests and budget.
-- `message` holds the customer's requirements.
ALTER TABLE talent_enquiries
  ADD COLUMN event_time TIME NULL AFTER event_date,
  ADD COLUMN duration_minutes SMALLINT UNSIGNED NULL AFTER event_time,
  ADD COLUMN venue VARCHAR(255) NULL AFTER city,
  ADD COLUMN guests INT UNSIGNED NULL AFTER venue,
  ADD COLUMN budget_paise INT UNSIGNED NULL AFTER guests;
