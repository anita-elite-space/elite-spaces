-- Safety team permission (incidents, investigations, evidence). Super admins get it automatically.
INSERT IGNORE INTO admin_permissions (user_id, permission)
SELECT user_id, 'safety.manage' FROM admin_permissions WHERE permission = 'admins.manage';
