-- Messages in a customer care chat. sender_id is the user or the admin who wrote it (NULL for system lines).
-- Customers only ever see "Elite Spaces support" for team replies, never the staff member's name.
CREATE TABLE support_messages (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  conversation_id BIGINT UNSIGNED NOT NULL,
  sender ENUM('user', 'support', 'system') NOT NULL,
  sender_id BIGINT UNSIGNED NULL,
  body TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (conversation_id) REFERENCES support_conversations(id) ON DELETE CASCADE,
  FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_support_messages (conversation_id, id),
  INDEX idx_support_messages_sender (sender_id, created_at)
) ENGINE=InnoDB;
