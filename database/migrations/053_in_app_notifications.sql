-- In-app notifications (the bell). The same events can later also go out by SMS/push as extra rows.
-- Title and text are kept in payload; owner notifications never contain amounts or customer contact details.
ALTER TABLE notifications
  MODIFY COLUMN channel ENUM('push', 'sms', 'whatsapp', 'email', 'in_app') NOT NULL,
  ADD COLUMN link VARCHAR(255) NULL AFTER payload,
  ADD COLUMN read_at DATETIME NULL AFTER sent_at,
  ADD INDEX idx_notifications_inbox (user_id, channel, read_at, id);
