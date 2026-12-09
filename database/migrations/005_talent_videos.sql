-- Showreel links (YouTube, Instagram or any https link) for a talent profile.
CREATE TABLE talent_videos (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  talent_id BIGINT UNSIGNED NOT NULL,
  url VARCHAR(500) NOT NULL,
  title VARCHAR(160) NULL,
  sort_order SMALLINT NOT NULL DEFAULT 0,
  FOREIGN KEY (talent_id) REFERENCES talent_profiles(id) ON DELETE CASCADE
) ENGINE=InnoDB;
