-- Likes on Showcase videos (signed-in users only). Removed when the user's account is deleted
-- and automatically when the video is deleted.
CREATE TABLE showcase_likes (
  user_id BIGINT UNSIGNED NOT NULL,
  media_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, media_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (media_id) REFERENCES talent_media(id) ON DELETE CASCADE,
  INDEX idx_likes_media (media_id)
) ENGINE=InnoDB;
