-- Customer care permission (Admin → Support). Super admins get it automatically.
INSERT IGNORE INTO admin_permissions (user_id, permission)
SELECT user_id, 'support.manage' FROM admin_permissions WHERE permission = 'admins.manage';
