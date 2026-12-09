-- Safety: "Report a problem" (rules section 21). Reports become incidents reviewed by the safety team:
-- safety reports within 1 hour, others within 24 hours (due_at). The reporter is confidential (admins only).
-- accused_*: the person/profile the report is about, when known; investigating suspends them.
CREATE TABLE incidents (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reporter_id BIGINT UNSIGNED NOT NULL,
  category ENUM('safety','misconduct','fake_profile','off_platform','payment_fraud','other') NOT NULL,
  subject_type ENUM('talent','showcase_video','gig','match_request','general') NOT NULL,
  subject_id BIGINT UNSIGNED NULL,
  accused_user_id BIGINT UNSIGNED NULL,
  accused_talent_id BIGINT UNSIGNED NULL,
  description VARCHAR(4000) NOT NULL,
  status ENUM('open','investigating','resolved') NOT NULL DEFAULT 'open',
  outcome ENUM('no_action','warning','permanent_ban') NULL,
  police_referred TINYINT(1) NOT NULL DEFAULT 0,
  talent_status_before VARCHAR(30) NULL,
  due_at DATETIME NOT NULL,
  resolved_at DATETIME NULL,
  handled_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (reporter_id) REFERENCES users(id),
  INDEX idx_incidents_status (status, due_at),
  INDEX idx_incidents_accused_user (accused_user_id, status),
  INDEX idx_incidents_reporter (reporter_id)
) ENGINE=InnoDB;
