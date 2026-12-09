-- Phase 2: talent sign up and manage their own profile (rules section 4).
-- user_id links a profile to the talent's own account (one profile per account; admin-created profiles have none).
-- status_changed_at drives the 30-day wait before a rejected talent can reapply.
ALTER TABLE talent_profiles
  ADD COLUMN user_id BIGINT UNSIGNED NULL AFTER id,
  ADD COLUMN styles VARCHAR(255) NULL AFTER headline,
  ADD COLUMN travel_cities VARCHAR(255) NULL AFTER city,
  ADD COLUMN price_max_paise INT UNSIGNED NULL AFTER starting_price_paise,
  ADD COLUMN team_size SMALLINT UNSIGNED NOT NULL DEFAULT 1 AFTER price_max_paise,
  ADD COLUMN past_events TEXT NULL AFTER bio,
  ADD COLUMN agreement_version VARCHAR(40) NULL AFTER consent_at,
  ADD COLUMN agreement_accepted_at DATETIME NULL AFTER agreement_version,
  ADD COLUMN status_changed_at DATETIME NULL AFTER status_reason,
  ADD UNIQUE KEY uq_talent_user (user_id),
  ADD CONSTRAINT fk_talent_user FOREIGN KEY (user_id) REFERENCES users(id);
