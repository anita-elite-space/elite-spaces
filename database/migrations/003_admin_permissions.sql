-- Fine-grained admin permissions. Checked in the database on every admin request.
CREATE TABLE admin_permissions (
  user_id BIGINT UNSIGNED NOT NULL,
  permission VARCHAR(40) NOT NULL,
  granted_by BIGINT UNSIGNED NULL,
  granted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, permission),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Existing admins keep full access (including managing other admins) so nobody is locked out.
INSERT INTO admin_permissions (user_id, permission)
SELECT u.id, p.permission
  FROM users u
  CROSS JOIN (
    SELECT 'studios.manage' AS permission UNION ALL SELECT 'studios.review' UNION ALL
    SELECT 'areas.manage' UNION ALL SELECT 'owners.manage' UNION ALL SELECT 'admins.manage'
  ) p
 WHERE u.role = 'admin';
