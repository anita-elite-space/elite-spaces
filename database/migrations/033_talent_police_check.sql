-- Police verification (rules section 21: required for events with children). Marked by an admin after checking
-- the police clearance certificate offline; valid until police_verified_until (default 1 year).
ALTER TABLE talent_profiles
  ADD COLUMN police_verified_until DATE NULL AFTER social_note,
  ADD COLUMN police_note VARCHAR(500) NULL AFTER police_verified_until;
