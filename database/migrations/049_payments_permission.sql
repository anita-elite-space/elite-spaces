-- Admin permission for Admin → Bookings (find bookings, cancel with refund). Super admins get it automatically.
INSERT IGNORE INTO admin_permissions (user_id, permission)
SELECT user_id, 'payments.manage' FROM admin_permissions WHERE permission = 'admins.manage';
