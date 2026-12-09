-- Phase 3b: identity (ID + live selfie), audition and social-media ownership checks.
-- Only the ID type and its last 4 digits are stored as data; never a full Aadhaar/ID number.
-- social_handle is private (golden rule: customers never see a talent's social accounts).
ALTER TABLE talent_profiles
  ADD COLUMN id_type ENUM('pan','aadhaar_masked','passport','driving_licence','voter_id') NULL AFTER agreement_accepted_at,
  ADD COLUMN id_last4 CHAR(4) NULL AFTER id_type,
  ADD COLUMN kyc_status ENUM('not_submitted','pending','approved','rejected') NOT NULL DEFAULT 'not_submitted' AFTER id_last4,
  ADD COLUMN kyc_note VARCHAR(500) NULL AFTER kyc_status,
  ADD COLUMN audition_status ENUM('not_submitted','pending','approved','rejected') NOT NULL DEFAULT 'not_submitted' AFTER kyc_note,
  ADD COLUMN audition_note VARCHAR(500) NULL AFTER audition_status,
  ADD COLUMN social_code CHAR(11) NULL AFTER audition_note,
  ADD COLUMN social_platform ENUM('instagram','youtube') NULL AFTER social_code,
  ADD COLUMN social_handle VARCHAR(100) NULL AFTER social_platform,
  ADD COLUMN social_status ENUM('not_submitted','pending','verified','rejected') NOT NULL DEFAULT 'not_submitted' AFTER social_handle,
  ADD COLUMN social_note VARCHAR(500) NULL AFTER social_status,
  ADD UNIQUE KEY uq_talent_social_code (social_code);
