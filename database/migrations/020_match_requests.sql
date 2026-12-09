-- Get Matched (rules section 20): a customer's event brief; our team replies with a shortlist of up to 3 talents
-- within 6 working hours (due_at). The customer picks one (which creates a normal talent enquiry) or asks for
-- other options (more_requested, a new due_at).
CREATE TABLE match_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  categories SET('choreographer','dancer','singer','musician','dj','anchor','other') NOT NULL,
  event_type ENUM('corporate','wedding','private_party','film_shoot','music_video','stage_show','other') NOT NULL,
  event_date DATE NOT NULL,
  event_time TIME NULL,
  duration_minutes SMALLINT UNSIGNED NULL,
  city VARCHAR(80) NOT NULL,
  venue VARCHAR(255) NULL,
  guests INT UNSIGNED NULL,
  budget_min_paise INT UNSIGNED NULL,
  budget_max_paise INT UNSIGNED NULL,
  style VARCHAR(255) NULL,
  mood VARCHAR(255) NULL,
  notes VARCHAR(1000) NULL,
  status ENUM('new','shortlisted','more_requested','picked','cancelled','closed') NOT NULL DEFAULT 'new',
  customer_comment VARCHAR(500) NULL,
  admin_note VARCHAR(500) NULL,
  due_at DATETIME NOT NULL,
  shortlisted_at DATETIME NULL,
  picked_talent_id BIGINT UNSIGNED NULL,
  picked_enquiry_id BIGINT UNSIGNED NULL,
  handled_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_match_status_due (status, due_at),
  INDEX idx_match_user (user_id, status)
) ENGINE=InnoDB;
