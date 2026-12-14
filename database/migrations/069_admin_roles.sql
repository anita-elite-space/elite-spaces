-- Role management: one permission per admin screen, named roles (bundles of screen permissions) and per-person
-- extra permissions. What a person may do = their roles' permissions + their extras (view admin_effective_permissions).

-- 1) One permission per screen. Everyone keeps exactly the screens they had.
--    "Bookings and refunds" (payments.manage) becomes Bookings, Space reports, Damage claims and Payouts.
INSERT IGNORE INTO admin_permissions (user_id, permission)
SELECT ap.user_id, x.permission FROM admin_permissions ap
  JOIN (SELECT 'bookings.manage' AS permission UNION ALL SELECT 'disputes.manage' UNION ALL SELECT 'damage.manage' UNION ALL SELECT 'payouts.manage') x
 WHERE ap.permission = 'payments.manage';
DELETE FROM admin_permissions WHERE permission = 'payments.manage';
--    "Manage talent" also covered Match requests, Gigs and Enquiries.
INSERT IGNORE INTO admin_permissions (user_id, permission)
SELECT ap.user_id, x.permission FROM admin_permissions ap
  JOIN (SELECT 'matches.manage' AS permission UNION ALL SELECT 'gigs.manage' UNION ALL SELECT 'enquiries.manage') x
 WHERE ap.permission = 'talent.manage';
--    Reviews were open to space reviewers and managers; the audit log to super admins.
INSERT IGNORE INTO admin_permissions (user_id, permission)
SELECT DISTINCT user_id, 'reviews.manage' FROM admin_permissions WHERE permission IN ('studios.review', 'studios.manage');
INSERT IGNORE INTO admin_permissions (user_id, permission)
SELECT user_id, 'audit.view' FROM admin_permissions WHERE permission = 'admins.manage';

-- 2) Roles.
CREATE TABLE admin_roles (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(255) NULL,
  -- Built-in roles cannot be renamed or deleted; the Super admin role always has every permission.
  builtin_key VARCHAR(40) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_admin_roles_name (name),
  UNIQUE KEY uq_admin_roles_builtin (builtin_key)
) ENGINE=InnoDB;

CREATE TABLE admin_role_permissions (
  role_id BIGINT UNSIGNED NOT NULL,
  permission VARCHAR(40) NOT NULL,
  PRIMARY KEY (role_id, permission),
  FOREIGN KEY (role_id) REFERENCES admin_roles(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE admin_user_roles (
  user_id BIGINT UNSIGNED NOT NULL,
  role_id BIGINT UNSIGNED NOT NULL,
  granted_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, role_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (role_id) REFERENCES admin_roles(id) ON DELETE CASCADE,
  FOREIGN KEY (granted_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT INTO admin_roles (name, description, builtin_key) VALUES
  ('Super admin', 'Every screen, including admins, roles and the audit log', 'super_admin'),
  ('BG team', 'Background verification of new spaces: documents, site visit and every detail (read-only)', 'bg_team'),
  ('Final approver', 'Approves and publishes spaces the BG team has checked; handles reviews', 'final_approver'),
  ('Space manager', 'Adds and edits spaces, areas and owners; handles reviews', 'space_manager'),
  ('Payments team', 'Bookings and refunds, space reports, damage claims and weekly payouts', 'payments_team'),
  ('Customer care', 'Help & support chats', 'customer_care'),
  ('Safety team', 'Safety reports and investigations', 'safety_team'),
  ('Talent team', 'Talent profiles, match requests, gigs and enquiries', 'talent_team'),
  ('Talent verification', 'Talent ID documents and selfies (every view is logged)', 'talent_verification');

INSERT INTO admin_role_permissions (role_id, permission)
SELECT r.id, x.permission FROM admin_roles r JOIN (
  SELECT 'studios.manage' AS permission UNION ALL SELECT 'studios.review' UNION ALL SELECT 'properties.verify' UNION ALL
  SELECT 'areas.manage' UNION ALL SELECT 'owners.manage' UNION ALL SELECT 'bookings.manage' UNION ALL SELECT 'disputes.manage' UNION ALL
  SELECT 'damage.manage' UNION ALL SELECT 'payouts.manage' UNION ALL SELECT 'reviews.manage' UNION ALL SELECT 'talent.manage' UNION ALL
  SELECT 'talent.kyc' UNION ALL SELECT 'matches.manage' UNION ALL SELECT 'gigs.manage' UNION ALL SELECT 'enquiries.manage' UNION ALL
  SELECT 'safety.manage' UNION ALL SELECT 'support.manage' UNION ALL SELECT 'admins.manage' UNION ALL SELECT 'audit.view'
) x WHERE r.builtin_key = 'super_admin';
INSERT INTO admin_role_permissions (role_id, permission) SELECT id, 'properties.verify' FROM admin_roles WHERE builtin_key = 'bg_team';
INSERT INTO admin_role_permissions (role_id, permission) SELECT id, p FROM admin_roles JOIN (SELECT 'studios.review' AS p UNION ALL SELECT 'reviews.manage') x WHERE builtin_key = 'final_approver';
INSERT INTO admin_role_permissions (role_id, permission) SELECT id, p FROM admin_roles JOIN (SELECT 'studios.manage' AS p UNION ALL SELECT 'areas.manage' UNION ALL SELECT 'owners.manage' UNION ALL SELECT 'reviews.manage') x WHERE builtin_key = 'space_manager';
INSERT INTO admin_role_permissions (role_id, permission) SELECT id, p FROM admin_roles JOIN (SELECT 'bookings.manage' AS p UNION ALL SELECT 'disputes.manage' UNION ALL SELECT 'damage.manage' UNION ALL SELECT 'payouts.manage') x WHERE builtin_key = 'payments_team';
INSERT INTO admin_role_permissions (role_id, permission) SELECT id, 'support.manage' FROM admin_roles WHERE builtin_key = 'customer_care';
INSERT INTO admin_role_permissions (role_id, permission) SELECT id, 'safety.manage' FROM admin_roles WHERE builtin_key = 'safety_team';
INSERT INTO admin_role_permissions (role_id, permission) SELECT id, p FROM admin_roles JOIN (SELECT 'talent.manage' AS p UNION ALL SELECT 'matches.manage' UNION ALL SELECT 'gigs.manage' UNION ALL SELECT 'enquiries.manage') x WHERE builtin_key = 'talent_team';
INSERT INTO admin_role_permissions (role_id, permission) SELECT id, 'talent.kyc' FROM admin_roles WHERE builtin_key = 'talent_verification';

-- 3) Existing admins: super admins get the Super admin role; people with only BG verification get the BG team role.
--    Their individual permissions that the role already gives are removed (anything else stays as an extra).
INSERT INTO admin_user_roles (user_id, role_id)
SELECT DISTINCT ap.user_id, r.id FROM admin_permissions ap JOIN admin_roles r ON r.builtin_key = 'super_admin'
 WHERE ap.permission = 'admins.manage';
INSERT INTO admin_user_roles (user_id, role_id)
SELECT ap.user_id, r.id FROM admin_permissions ap JOIN admin_roles r ON r.builtin_key = 'bg_team'
 GROUP BY ap.user_id, r.id HAVING COUNT(*) = 1 AND MAX(ap.permission) = 'properties.verify';
DELETE ap FROM admin_permissions ap
  JOIN admin_user_roles ur ON ur.user_id = ap.user_id
  JOIN admin_role_permissions rp ON rp.role_id = ur.role_id AND rp.permission = ap.permission;

-- 4) What each admin may do: extras + roles. Every permission check reads this.
CREATE VIEW admin_effective_permissions AS
  SELECT user_id, permission FROM admin_permissions
  UNION
  SELECT ur.user_id, rp.permission FROM admin_user_roles ur JOIN admin_role_permissions rp ON rp.role_id = ur.role_id;
