-- Open gigs board (rules section 20): admin posts an event requirement to matching verified talent.
-- Talents never see the customer (golden rule) and, by decision of 2026-12-09, never see the budget either:
-- budget_* is for admins only. match_request_id links a gig posted from a Get Matched request.
CREATE TABLE gigs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(160) NOT NULL,
  categories SET('choreographer','dancer','singer','musician','dj','anchor','other') NOT NULL,
  event_type ENUM('corporate','wedding','private_party','film_shoot','music_video','stage_show','other') NOT NULL,
  event_date DATE NOT NULL,
  event_time TIME NULL,
  duration_minutes SMALLINT UNSIGNED NULL,
  city VARCHAR(80) NOT NULL,
  area VARCHAR(120) NULL,
  guests INT UNSIGNED NULL,
  budget_min_paise INT UNSIGNED NULL,
  budget_max_paise INT UNSIGNED NULL,
  requirements VARCHAR(2000) NULL,
  apply_by DATETIME NOT NULL,
  status ENUM('draft','open','closed','filled','cancelled') NOT NULL DEFAULT 'draft',
  match_request_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (match_request_id) REFERENCES match_requests(id),
  INDEX idx_gigs_status (status, apply_by)
) ENGINE=InnoDB;
