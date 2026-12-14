-- FAQ chat insights: per question, how often it was opened and whether it helped. Counts only (no user, no IP).
CREATE TABLE faq_stats (
  question_id VARCHAR(60) NOT NULL PRIMARY KEY,
  views INT UNSIGNED NOT NULL DEFAULT 0,
  helpful INT UNSIGNED NOT NULL DEFAULT 0,
  not_helpful INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
