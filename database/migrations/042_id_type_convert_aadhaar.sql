-- Step 2 of 3: existing "Masked Aadhaar" entries become "Aadhaar card".
UPDATE talent_profiles SET id_type = 'aadhaar' WHERE id_type = 'aadhaar_masked';
