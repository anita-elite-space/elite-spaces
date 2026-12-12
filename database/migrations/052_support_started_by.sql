-- Who opened a support chat: the user (Help & support) or our team ("Message owner" in the admin console).
ALTER TABLE support_conversations
  ADD COLUMN started_by ENUM('user', 'support') NOT NULL DEFAULT 'user' AFTER topic;
