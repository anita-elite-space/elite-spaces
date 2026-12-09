-- Rules section 21: every talent has at least one emergency contact before getting work (used for SOS later).
-- Private: visible only to the talent and to safety/verification admins. Deleted with the account.
CREATE TABLE talent_emergency_contacts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  talent_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  relation VARCHAR(60) NOT NULL,
  phone VARCHAR(15) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (talent_id) REFERENCES talent_profiles(id) ON DELETE CASCADE,
  INDEX idx_contacts_talent (talent_id)
) ENGINE=InnoDB;
