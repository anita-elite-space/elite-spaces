-- suspended_at: account suspended during a safety investigation (cannot sign in). A permanent ban uses is_active = 0.
-- conduct_*: the Code of Conduct version accepted, required before the first enquiry, request, application or submission.
ALTER TABLE users
  ADD COLUMN suspended_at DATETIME NULL AFTER is_active,
  ADD COLUMN conduct_version VARCHAR(40) NULL AFTER age_confirmed_at,
  ADD COLUMN conduct_accepted_at DATETIME NULL AFTER conduct_version;
