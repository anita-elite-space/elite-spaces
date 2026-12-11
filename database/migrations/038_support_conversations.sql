-- Customer care chat: one row per conversation between a signed-in user and our support team.
-- Unread counters drive the badges; last_sender tells whether the team or the customer should reply next.
-- Deleted with the account (purgeDueAccounts); messages go with it (ON DELETE CASCADE).
CREATE TABLE support_conversations (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  topic VARCHAR(20) NOT NULL,
  status ENUM('open', 'closed') NOT NULL DEFAULT 'open',
  last_sender ENUM('user', 'support') NOT NULL DEFAULT 'user',
  last_message_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  user_unread INT UNSIGNED NOT NULL DEFAULT 0,
  support_unread INT UNSIGNED NOT NULL DEFAULT 0,
  support_replied TINYINT(1) NOT NULL DEFAULT 0,
  assigned_admin_id BIGINT UNSIGNED NULL,
  closed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (assigned_admin_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_support_user (user_id, status),
  INDEX idx_support_inbox (status, last_sender, last_message_at)
) ENGINE=InnoDB;
