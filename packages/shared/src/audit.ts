// Readable names for audit_log actions (admin Audit log and the owner Activity page).
// Unknown actions fall back to a tidied version of the code, so a new action never breaks the pages.

export const AUDIT_LABELS: Record<string, string> = {
  // spaces
  space_create: 'Created the space',
  space_update: 'Edited the space details',
  space_hours: 'Updated opening hours',
  space_equipment: 'Updated the equipment list',
  space_rules: 'Updated the house rules',
  space_photos_upload: 'Uploaded photos',
  space_photo_delete: 'Deleted a photo',
  space_photos_reorder: 'Changed the photo order or cover',
  space_owner_rates: 'Updated expected rates',
  space_prices: 'Changed customer prices',
  space_submit: 'Sent the space for review',
  space_note: 'Wrote a review note',
  space_publish: 'Published the space',
  space_verify: 'Approved the space',
  space_reject: 'Sent the space back for changes',
  space_suspend: 'Suspended the space',
  space_unsuspend: 'Made the space live again',
  space_close_request: 'Asked to close the space',
  space_close_cancel: 'Cancelled the closure request',
  space_close_approve: 'Approved closing the space',
  space_close_decline: 'Declined closing the space',
  space_closed: 'Space closed for good',
  space_delete: 'Deleted a draft space',
  block_create: 'Blocked time in the calendar',
  block_delete: 'Removed blocked time',
  area_create: 'Added an area',
  area_update: 'Changed an area',
  // bookings and payments
  payment_captured: 'Payment received',
  payment_refund_unbookable: 'Paid too late: full refund started',
  owner_booking_approve: 'Approved a booking request',
  owner_booking_decline: 'Declined a booking request',
  booking_auto_decline: 'Request declined automatically (no answer in time)',
  booking_cancel_paid: 'Customer cancelled a paid booking',
  booking_admin_cancel: 'Elite Spaces cancelled a booking',
  booking_completed: 'Booking completed',
  // owner & property verification
  property_docs_upload: 'Uploaded verification documents',
  property_submit: 'Sent documents for verification',
  property_doc_view: 'Opened a verification document',
  property_doc_view_owner: 'Owner opened their own verification document',
  admin_access: 'Changed a staff member’s roles and screens',
  area_pincode_add: 'Added a pincode to an area',
  pincodes_import: 'Imported the India pincode list',
  area_pincode_remove: 'Removed a pincode from an area',
  booking_reschedule: 'Customer moved a booking',
  booking_reschedule_request: 'Customer asked to move a booking',
  booking_reschedule_approve: 'Approved a new booking time',
  booking_reschedule_decline: 'Declined a new booking time',
  booking_reschedule_cancel: 'Customer withdrew a reschedule request',
  booking_reschedule_expire: 'Reschedule request not answered in time',
  admin_role_create: 'Created a staff role',
  admin_role_update: 'Changed a staff role',
  admin_role_delete: 'Deleted a staff role',
  space_bg_approve: 'BG team sent the space for final approval',
  space_return_to_bg: 'Returned the space to the BG team',
  property_visit: 'Recorded a site visit',
  property_checklist: 'Updated the verification checklist',
  property_verify: 'Verified the owner and property',
  property_send_back: 'Asked for different verification documents',
  property_deadline_suspend: 'Space paused: verification not done in time',
  property_files_deleted: 'Verification documents deleted (retention)',
  // disputes
  dispute_open: 'Customer reported the space was not ready',
  dispute_reply: 'Owner replied to a report',
  dispute_uphold: 'Report upheld: full refund, no payment to the owner',
  dispute_partial: 'Report partly upheld: partial refund',
  dispute_reject: 'Report rejected: booking stands',
  space_auto_suspend: 'Space suspended automatically (3 upheld reports)',
  // damage claims
  damage_report: 'Owner reported damage (to our team)',
  damage_forward: 'Forwarded a damage claim to the customer',
  damage_reject: 'Rejected a damage claim',
  damage_response: 'Customer replied to a damage claim',
  damage_decide: 'Decided a damage claim',
  damage_paid: 'Customer paid for damage',
  checkin_photos: 'Customer added check-in photos',
  // payouts
  payout_calculate: 'Calculated weekly payouts',
  payout_paid: 'Payout marked as paid',
  // accounts and admins
  owner_onboard: 'Became a space owner',
  owner_create: 'Added a space owner',
  admin_create: 'Added an admin',
  admin_permissions: 'Changed admin permissions',
  admin_remove: 'Removed an admin',
  make_admin: 'Made an admin (server command)',
  profile_update: 'Updated their profile',
  conduct_accept: 'Accepted the Code of Conduct',
  account_delete_requested: 'Asked to delete their account',
  account_delete_cancelled: 'Cancelled account deletion',
  account_deleted: 'Account deleted',
  // support
  support_start: 'Started a support chat',
  support_assign: 'Took a support chat',
  support_close: 'Closed a support chat',
  support_reopen: 'Reopened a support chat',
  // talent
  talent_create: 'Created a talent profile',
  talent_update: 'Edited a talent profile',
  talent_self_create: 'Talent started their profile',
  talent_self_update: 'Talent edited their profile',
  talent_self_submit: 'Talent sent their profile for review',
  talent_submit: 'Sent a talent profile for review',
  talent_start_review: 'Started reviewing a talent profile',
  talent_verify: 'Verified a talent profile',
  talent_request_changes: 'Asked talent for changes',
  talent_reject: 'Rejected a talent profile',
  talent_suspend: 'Suspended a talent profile',
  talent_reinstate: 'Reinstated a talent profile',
  talent_block: 'Blocked a talent profile',
  talent_badge: 'Changed a talent badge',
  talent_kyc_submit: 'Talent uploaded ID verification',
  talent_audition_submit: 'Talent uploaded an audition video',
  talent_social_submit: 'Talent added a social account check',
  talent_photos_upload: 'Talent uploaded portfolio photos',
  talent_video_upload: 'Talent uploaded a portfolio video',
  talent_videos: 'Changed talent videos',
  talent_media_approve: 'Approved a portfolio item',
  talent_media_reject: 'Rejected a portfolio item',
  emergency_contacts_update: 'Updated emergency contacts',
  police_verified: 'Marked police verification',
  police_removed: 'Removed police verification',
  enquiry_update: 'Updated an enquiry',
  match_request_create: 'New Get Matched request',
  match_shortlist: 'Sent a shortlist',
  match_more_options: 'Asked for more options',
  match_pick: 'Picked a talent from the shortlist',
  match_cancel: 'Cancelled a match request',
  match_close: 'Closed a match request',
  gig_create: 'Created a gig',
  gig_update: 'Edited a gig',
  gig_open: 'Opened a gig',
  gig_close: 'Closed a gig',
  gig_cancel: 'Cancelled a gig',
  gig_apply: 'Applied to a gig',
  gig_withdraw: 'Withdrew a gig application',
  gig_select: 'Selected gig applicants',
  gig_decline_safety: 'Declined a gig for safety',
  // safety
  report_create: 'New safety report',
  incident_investigate: 'Started an investigation',
  incident_note: 'Added an investigation note',
  incident_resolve: 'Resolved a safety report',
};

export function auditLabel(action: string): string {
  if (AUDIT_LABELS[action]) return AUDIT_LABELS[action];
  const words = action.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Admin Audit log filter areas, by audit_log.entity. */
export const AUDIT_AREAS = {
  spaces: { label: 'Spaces', entities: ['space', 'locality'] },
  bookings: { label: 'Bookings & payments', entities: ['booking'] },
  payouts: { label: 'Payouts', entities: ['payout', 'payout_week'] },
  talent: { label: 'Talent', entities: ['talent', 'talent_enquiry', 'gig', 'match_request'] },
  safety: { label: 'Safety', entities: ['incident'] },
  support: { label: 'Support', entities: ['support_conversation'] },
  accounts: { label: 'Admins & accounts', entities: ['user'] },
} as const;
export type AuditArea = keyof typeof AUDIT_AREAS;
export const AUDIT_AREA_KEYS = Object.keys(AUDIT_AREAS) as AuditArea[];

/** Owner Activity filter types. */
export const OWNER_ACTIVITY_TYPES = ['space', 'booking', 'payout'] as const;
export type OwnerActivityType = (typeof OWNER_ACTIVITY_TYPES)[number];

/** One line on the owner's Activity page. No staff names, prices, amounts or customer details. */
export interface OwnerActivity {
  id: number;
  at: string;
  who: 'you' | 'team' | 'customer' | 'system';
  type: OwnerActivityType;
  text: string;
  spaceId: number | null;
  spaceName: string | null;
  bookingCode: string | null;
}

/** One line of the admin Audit log. */
export interface AdminAuditEntry {
  id: number;
  at: string;
  actor: { id: number; name: string | null; role: string; phoneLast4: string | null } | null;
  action: string;
  label: string;
  entity: string;
  entityId: number | null;
  /** Readable name of the thing (space name, booking code, talent name...) when known. */
  subject: string | null;
  /** Admin page for the thing, when there is one. */
  link: string | null;
  meta: Record<string, unknown> | null;
}
