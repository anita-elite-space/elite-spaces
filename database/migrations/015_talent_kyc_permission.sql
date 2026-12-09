-- Viewing ID documents and selfies needs its own permission (rules section 18: authorised admins only).
-- Super admins (admins.manage) get it automatically.
INSERT IGNORE INTO admin_permissions (user_id, permission)
SELECT user_id, 'talent.kyc' FROM admin_permissions WHERE permission = 'admins.manage';
