-- Review conversation for a space between its owner and our team: submissions (with the owner's note), send-backs
-- (with tick-box reasons and a note), approvals, suspensions and free notes. Shown to the owner and to admins.
CREATE TABLE space_review_notes (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  space_id BIGINT UNSIGNED NOT NULL,
  author_id BIGINT UNSIGNED NULL,
  author_role ENUM('owner', 'admin', 'system') NOT NULL,
  kind ENUM('submitted', 'sent_back', 'approved', 'note', 'suspended', 'unsuspended') NOT NULL,
  reasons JSON NULL,
  body TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_review_notes_space (space_id, id)
) ENGINE=InnoDB;
