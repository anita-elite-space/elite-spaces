-- ID type "Aadhaar card" replaces "Masked Aadhaar" (step 1 of 3: allow the new value).
-- Still only the ID type and last 4 digits are stored as data; the ID photo stays in private storage.
ALTER TABLE talent_profiles
  MODIFY COLUMN id_type ENUM('pan','aadhaar_masked','aadhaar','passport','driving_licence','voter_id') NULL;
