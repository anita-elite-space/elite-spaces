-- Videos a signed-in user saved from the Showcase feed (their "Saved" page).
CREATE TABLE showcase_saves (
  user_id BIGINT UNSIGNED NOT NULL,
  media_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, media_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (media_id) REFERENCES talent_media(id) ON DELETE CASCADE
) ENGINE=InnoDB;
