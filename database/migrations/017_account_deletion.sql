-- Profile and account deletion (CLAUDE.md rule 7: 18+, in-app deletion; DPDP Act).
-- age_confirmed_at: when the person confirmed they are 18 or older (at sign-in). No date of birth is stored.
-- deletion_requested_at: set when they ask to delete; the account is hidden at once and purged after 14 days
-- unless they sign in again (which cancels). deleted_at marks the purge.
ALTER TABLE users
  ADD COLUMN age_confirmed_at DATETIME NULL AFTER is_active,
  ADD COLUMN deletion_requested_at DATETIME NULL AFTER updated_at,
  ADD INDEX idx_users_deletion (deletion_requested_at);
