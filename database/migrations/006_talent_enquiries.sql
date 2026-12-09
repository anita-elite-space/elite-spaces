-- "I'm interested" requests from signed-in users. Admins follow up and connect both sides.
CREATE TABLE talent_enquiries (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  talent_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  event_type ENUM('corporate','wedding','private_party','film_shoot','music_video','stage_show','other') NOT NULL,
  event_date DATE NULL,
  city VARCHAR(80) NULL,
  message VARCHAR(1000) NULL,
  status ENUM('new','contacted','closed') NOT NULL DEFAULT 'new',
  admin_note VARCHAR(500) NULL,
  handled_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (talent_id) REFERENCES talent_profiles(id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_enquiries_status (status, created_at),
  INDEX idx_enquiries_user_talent (user_id, talent_id, created_at)
) ENGINE=InnoDB;
