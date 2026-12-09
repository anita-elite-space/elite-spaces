-- Existing profiles: first name from the full name, and a new URL slug that no longer contains the surname.
-- Old "published" profiles become "verified" but keep the Basic badge, so they stay out of public search
-- until an admin confirms the ID check and sets the ✅ ID Verified badge. Old "hidden" profiles become "suspended".
UPDATE talent_profiles
   SET first_name = SUBSTRING_INDEX(TRIM(name), ' ', 1),
       slug = CONCAT(LOWER(REGEXP_REPLACE(SUBSTRING_INDEX(TRIM(name), ' ', 1), '[^A-Za-z0-9]+', '')), '-', id),
       status = CASE status WHEN 'published' THEN 'verified' WHEN 'hidden' THEN 'suspended' ELSE status END;
