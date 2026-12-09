-- A talent's application to a gig: their price and a short message (contact details refused).
CREATE TABLE gig_applications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  gig_id BIGINT UNSIGNED NOT NULL,
  talent_id BIGINT UNSIGNED NOT NULL,
  price_paise INT UNSIGNED NOT NULL,
  message VARCHAR(1000) NULL,
  available TINYINT(1) NOT NULL DEFAULT 0,
  status ENUM('applied','withdrawn','shortlisted','not_selected') NOT NULL DEFAULT 'applied',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (gig_id) REFERENCES gigs(id) ON DELETE CASCADE,
  FOREIGN KEY (talent_id) REFERENCES talent_profiles(id),
  UNIQUE KEY uq_gig_talent (gig_id, talent_id),
  INDEX idx_app_talent (talent_id, status)
) ENGINE=InnoDB;
