-- Owner & property verification per space (decisions 2026-12-12): ID of the person listing (type + last 4 only as
-- data), proof the space is theirs (Index II / sale deed, or rent agreement + owner's NOC), a recent electricity
-- bill, a 30-90 s walkthrough video, and a site visit by our team. Files are private and only admins with
-- properties.verify can open them (each view is audited). A space cannot go live until verified.
CREATE TABLE space_verifications (
  space_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  status ENUM('not_started', 'submitted', 'verified', 'changes_requested') NOT NULL DEFAULT 'not_started',
  id_type ENUM('aadhaar', 'pan', 'passport', 'driving_licence', 'voter_id') NULL,
  id_last4 CHAR(4) NULL,
  ownership ENUM('owns', 'rents') NULL,
  checklist JSON NULL,
  visit_date DATE NULL,
  visit_by VARCHAR(120) NULL,
  visit_notes VARCHAR(1000) NULL,
  reasons JSON NULL,
  review_note VARCHAR(1000) NULL,
  submitted_at DATETIME NULL,
  verified_by BIGINT UNSIGNED NULL,
  verified_at DATETIME NULL,
  -- Spaces that were already live get 14 days to verify; after that the daily job suspends them.
  deadline_at DATETIME NULL,
  files_deleted_at DATETIME NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
  FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_space_verif_status (status, submitted_at)
) ENGINE=InnoDB;

CREATE TABLE space_verification_files (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  space_id BIGINT UNSIGNED NOT NULL,
  kind ENUM('id_front', 'id_back', 'index_ii', 'sale_deed', 'rent_agreement', 'noc', 'electricity_bill', 'walkthrough', 'visit_photo') NOT NULL,
  storage_key VARCHAR(255) NOT NULL,
  mime_type VARCHAR(40) NOT NULL,
  size_bytes INT UNSIGNED NOT NULL,
  duration_seconds INT UNSIGNED NULL,
  uploaded_by BIGINT UNSIGNED NULL,
  replaced TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
  FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_space_verif_files (space_id, kind)
) ENGINE=InnoDB;

-- Spaces already live: 14 days to verify.
INSERT INTO space_verifications (space_id, status, deadline_at)
SELECT id, 'not_started', UTC_TIMESTAMP() + INTERVAL 14 DAY FROM spaces WHERE status = 'verified';

-- New admin permission; super admins get it automatically.
INSERT IGNORE INTO admin_permissions (user_id, permission)
SELECT user_id, 'properties.verify' FROM admin_permissions WHERE permission = 'admins.manage';
