-- Talent search: performers and creators (choreographers, dancers, singers...) added by admins.
-- contact_phone / contact_email are for admins only and are never returned by public endpoints.
CREATE TABLE talent_profiles (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(190) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  category ENUM('choreographer','dancer','singer','musician','dj','anchor','other') NOT NULL,
  city VARCHAR(80) NOT NULL,
  headline VARCHAR(160) NOT NULL,
  bio TEXT NULL,
  experience_years TINYINT UNSIGNED NULL,
  languages VARCHAR(255) NULL,
  event_types SET('corporate','wedding','private_party','film_shoot','music_video','stage_show') NOT NULL DEFAULT '',
  starting_price_paise INT UNSIGNED NULL,
  photo_url VARCHAR(500) NULL,
  resume_url VARCHAR(500) NULL,
  contact_phone VARCHAR(15) NULL,
  contact_email VARCHAR(190) NULL,
  consent_at DATETIME NULL,
  status ENUM('draft','published','hidden') NOT NULL DEFAULT 'draft',
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_talent_search (status, category, city)
) ENGINE=InnoDB;
