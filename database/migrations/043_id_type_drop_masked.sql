-- Step 3 of 3: "Masked Aadhaar" is no longer an ID type.
ALTER TABLE talent_profiles
  MODIFY COLUMN id_type ENUM('pan','aadhaar','passport','driving_licence','voter_id') NULL;
