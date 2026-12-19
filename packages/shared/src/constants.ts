export const BOOKING_STATUSES = ['held', 'awaiting_owner', 'confirmed', 'completed', 'cancelled', 'refunded', 'no_show'] as const;
export const SPACE_TYPES = ['dance', 'music', 'podcast', 'photo', 'fitness', 'workshop', 'events', 'other'] as const;
/** Space size limits (owner form): carpet area in sq ft and how many people it seats. */
export const MIN_AREA_SQFT = 50;
export const MAX_AREA_SQFT = 100_000;
export const MAX_SPACE_CAPACITY = 5_000;
/** "Key and entry" note: how customers get in. Shown only on confirmed bookings; no contact details allowed. */
export const ACCESS_NOTE_MAX = 500;
/** Tap-to-fill suggestions for the "Key and entry" note: a short chip label and the sentence it adds (editable). */
export const ACCESS_NOTE_SUGGESTIONS = [
  { label: 'Security guard', text: 'Collect the key from the security guard at the main gate. Show your booking code.' },
  { label: 'Reception', text: 'The key is at the reception desk. Show your booking code.' },
  { label: 'Caretaker opens', text: 'Our caretaker opens the space 10 minutes before your booking and locks it after.' },
  { label: 'Shop next door', text: 'The key is with the shop next door. Show your booking code.' },
  { label: 'Return the key', text: 'Please return the key to the same place when you leave.' },
] as const;
export const CANCELLATION_POLICIES = ['flexible', 'moderate', 'strict'] as const;
export const LANGUAGES = ['en', 'hi', 'mr'] as const;
/** Days between asking to delete an account and the data being removed. Signing in during this time cancels it. */
export const ACCOUNT_DELETION_GRACE_DAYS = 14;
/**
 * Cities shown in the customer search's city list. Owners can list a space in any city (typed, filled from the
 * pincode); searching by pincode or ?city= works for every city. Talent has its own list (TALENT_CITIES).
 */
export const CITIES = ['Pune', 'Mumbai', 'Bengaluru'] as const;

/**
 * pending_review = with the BG team (background verification: documents, site visit, every detail);
 * bg_approved = the BG team sent it for final approval (an admin approves and publishes it: 'verified' = live).
 */
export const SPACE_STATUSES = ['draft', 'pending_review', 'bg_approved', 'verified', 'suspended', 'closing', 'closed'] as const;

/** Admin permissions. `admins.manage` makes someone a super admin (can manage other admins). */
/**
 * One permission per admin screen (Role management assigns them through roles or as extras per person).
 * `admins.manage` makes someone a super admin (admins and roles).
 */
export const ADMIN_PERMISSIONS = [
  'studios.manage', 'studios.review', 'properties.verify', 'areas.manage', 'owners.manage',
  'bookings.manage', 'disputes.manage', 'damage.manage', 'payouts.manage', 'reviews.manage',
  'talent.manage', 'talent.kyc', 'matches.manage', 'gigs.manage', 'enquiries.manage',
  'safety.manage', 'support.manage', 'admins.manage', 'audit.view',
] as const;

/** Talent search. */
export const TALENT_CATEGORIES = ['choreographer', 'dancer', 'singer', 'musician', 'dj', 'anchor', 'other'] as const;
export const EVENT_TYPES = ['corporate', 'wedding', 'private_party', 'film_shoot', 'music_video', 'stage_show'] as const;
/** An enquiry may also be for an event type not listed on the profile. */
export const ENQUIRY_EVENT_TYPES = [...EVENT_TYPES, 'other'] as const;
/** Profile review flow (docs/product/elite-talent-business-rules.md, section 4). */
export const TALENT_STATUSES = ['draft', 'submitted', 'under_review', 'verified', 'rejected', 'changes_requested', 'suspended', 'blocked', 'closed'] as const;
/** Verification badges, lowest first. Only PUBLIC_TALENT_BADGES appear in customer search. */
export const TALENT_BADGES = ['basic', 'id_verified', 'pro', 'elite'] as const;
export const PUBLIC_TALENT_BADGES = ['id_verified', 'pro', 'elite'] as const;
/** Elite Talent launches in Pune only; other cities later. */
export const TALENT_CITIES = ['Pune'] as const;
/** Version of the Talent Agreement a talent accepts when submitting. Change it when the text changes. */
export const TALENT_AGREEMENT_VERSION = '2026-12-draft-1';
/** A rejected talent may reapply after this many days (rules section 6). */
export const TALENT_REAPPLY_DAYS = 30;
export const MAX_TEAM_SIZE = 200;

/** Get Matched (rules section 20): our team replies with up to 3 talents within 6 working hours. */
export const MATCH_STATUSES = ['new', 'shortlisted', 'more_requested', 'picked', 'cancelled', 'closed'] as const;
export const MATCH_RESPONSE_HOURS = 6;
export const MATCH_SHORTLIST_MAX = 3;
export const MAX_OPEN_MATCH_REQUESTS = 3;
/** Concierge working hours, India time: every day 9 am to 9 pm. */
/** Safety (rules section 21): Report a problem. Safety reports are reviewed within 1 hour, others within 24. */
export const REPORT_CATEGORIES = ['safety', 'misconduct', 'fake_profile', 'off_platform', 'payment_fraud', 'other'] as const;
export const REPORT_SUBJECTS = ['talent', 'showcase_video', 'gig', 'match_request', 'general'] as const;
export const INCIDENT_STATUSES = ['open', 'investigating', 'resolved'] as const;
export const INCIDENT_OUTCOMES = ['no_action', 'warning', 'permanent_ban'] as const;
export const SAFETY_REVIEW_HOURS = 1;
export const REPORT_REVIEW_HOURS = 24;
export const MAX_REPORT_FILES = 3;
export const MAX_REPORTS_PER_DAY = 10;
/** Code of Conduct version. Change it when the text changes so everyone accepts the new version. */
export const CONDUCT_VERSION = '2026-12-draft-1';
/** Every talent needs 1 to 3 emergency contacts before getting work. */
export const MAX_EMERGENCY_CONTACTS = 3;
/** Owner approval of booking requests: answer within 24 hours, and at least 2 hours before the start. */
export const OWNER_RESPONSE_HOURS = 24;
export const OWNER_RESPONSE_BEFORE_START_HOURS = 2;
export const OWNER_BOOKING_TABS = ['requests', 'upcoming', 'past', 'cancelled'] as const;
/** Reviews: one per completed booking, within this many days of the end. */
export const REVIEW_WINDOW_DAYS = 30;
export const REVIEW_COMMENT_MAX = 1000;
/** Customer care chat (Help & support). Replies come during CONCIERGE_HOURS. */
export const SUPPORT_TOPICS = ['booking', 'refund', 'talent', 'studio', 'account', 'other'] as const;
export const SUPPORT_STATUSES = ['open', 'closed'] as const;
export const SUPPORT_MESSAGE_MAX = 2000;
export const MAX_OPEN_SUPPORT_CHATS = 3;
export const MAX_SUPPORT_MESSAGES_PER_HOUR = 60;
/** How often an open chat checks for new messages (no websockets needed). */
export const SUPPORT_POLL_SECONDS = 5;
/** Default validity of a police verification. */
export const POLICE_VERIFICATION_DAYS = 365;

/** Open gigs board (rules section 20). */
export const GIG_STATUSES = ['draft', 'open', 'closed', 'filled', 'cancelled'] as const;
export const GIG_APPLICATION_STATUSES = ['applied', 'withdrawn', 'shortlisted', 'not_selected', 'declined_safety'] as const;
export const GIG_SELECT_MAX = 3;
export const CONCIERGE_HOURS = { openHour: 9, closeHour: 21, days: [0, 1, 2, 3, 4, 5, 6] } as const;

/** Phase 3b verification. Only the ID type and last 4 digits are stored as data; ID photos stay in private storage. */
export const ID_TYPES = ['pan', 'aadhaar', 'passport', 'driving_licence', 'voter_id'] as const;
export const CHECK_STATUSES = ['not_submitted', 'pending', 'approved', 'rejected'] as const;
export const SOCIAL_STATUSES = ['not_submitted', 'pending', 'verified', 'rejected'] as const;
export const SOCIAL_PLATFORMS = ['instagram', 'youtube'] as const;
export const MEDIA_KINDS = ['id_front', 'id_back', 'selfie', 'audition', 'photo', 'video'] as const;
/** Upload limits. */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 150 * 1024 * 1024;
/** The audition is a 60-second performance; a little extra is allowed for start/stop. */
export const MAX_AUDITION_SECONDS = 90;
/** Portfolio limits (rules section 4: up to 10 photos and 3 videos). */
export const MAX_PORTFOLIO_PHOTOS = 10;
export const MAX_PORTFOLIO_VIDEOS = 3;
export const MAX_PORTFOLIO_VIDEO_SECONDS = 180;
/** Showcase feed: approved portfolio videos up to this length (decision 2026-12-09). */
/** Showcase is hidden from the website for now (links removed, pages show "not found"). Set to true to bring it back. */
export const SHOWCASE_ENABLED = false;
export const SHOWCASE_MAX_SECONDS = 60;
export const SHOWCASE_PAGE_SIZE = 8;
/** talent_declined: the talent declined for a safety reason (no penalty). */
export const ENQUIRY_STATUSES = ['new', 'contacted', 'closed', 'talent_declined'] as const;
export const MAX_TALENT_VIDEOS = 10;

/** Listing limits for owners. */
export const MAX_SPACE_PHOTOS = 10;
export const MAX_EQUIPMENT_ITEMS = 30;
export const MAX_SPACE_RULES = 20;
export const MIN_PRICE_PER_HOUR_PAISE = 10_000; // Rs 100
export const MAX_PRICE_PER_HOUR_PAISE = 10_000_000; // Rs 1,00,000

/** Display time zone. All times are stored in UTC. */
export const DISPLAY_TIME_ZONE = 'Asia/Kolkata';

export const HOLD_MINUTES = 10;
export const SLOT_MINUTES = 30;
/** Longest single booking. Bookings may not cross midnight (Asia/Kolkata). */
export const MAX_BOOKING_MINUTES = 12 * 60;
/** How far ahead a booking can start. */
export const BOOKING_WINDOW_DAYS = 60;
/** Rescheduling a confirmed booking: at least this many hours before it starts (and the new time too). */
export const RESCHEDULE_MIN_HOURS = 24;
/** At most this many reschedules per booking. */
export const MAX_RESCHEDULES = 2;
/** The new date must be within this many days of the original date. */
export const RESCHEDULE_WINDOW_DAYS = 7;
/** Spaces where the owner approves: they answer a reschedule request within this many hours (else declined). */
export const RESCHEDULE_RESPONSE_HOURS = 24;
/** Unexpired holds one user may have at the same time. */
export const MAX_ACTIVE_HOLDS_PER_USER = 3;
/** Platform commission, deducted from the studio payout (renter pays the listed price). Assumption: confirm before launch. */
export const COMMISSION_PERCENT = 15;

// ---------------------------------------------------------------- owner expected rates
/** Slots a studio owner states an expected rate for (what they want to EARN, before our commission). */
export const PRICE_SLOTS = ['morning', 'afternoon', 'evening', 'weekend', 'half_day', 'full_day'] as const;
/** Needed before a studio can be sent for review. */
export const REQUIRED_PRICE_SLOTS = ['morning', 'afternoon', 'evening'] as const;
/** Hourly slots (the rest are packages: half day = 4 hours, full day = 8 hours). */
export const HOURLY_PRICE_SLOTS = ['morning', 'afternoon', 'evening', 'weekend'] as const;
export const HALF_DAY_HOURS = 4;
export const FULL_DAY_HOURS = 8;
export const MAX_OWNER_DISCOUNT_PERCENT = 50;
/** Local (India) hours where the day slots start: morning until 12, afternoon 12-17, evening from 17. */
export const AFTERNOON_STARTS_HOUR = 12;
export const EVENING_STARTS_HOUR = 17;

// ---------------------------------------------------------------- space review (owner <-> our team)
/** Tick-box reasons when our team sends a space back to its owner. */
export const SEND_BACK_REASONS = [
  'photo_quality',
  'blurry_images',
  'more_photos',
  'address_unclear',
  'description_short',
  'hours_wrong',
  'equipment_incomplete',
  'rules_unclear',
  'rates_unclear',
] as const;
export const SEND_BACK_REASON_LABELS: Record<(typeof SEND_BACK_REASONS)[number], string> = {
  photo_quality: 'Photo quality is low',
  blurry_images: 'Images are blurry or unclear',
  more_photos: 'Need more photos (room, entrance, equipment)',
  address_unclear: 'Address or location unclear',
  description_short: 'Description too short',
  hours_wrong: 'Opening hours look wrong',
  equipment_incomplete: 'Equipment list incomplete',
  rules_unclear: 'House rules missing or unclear',
  rates_unclear: 'Expected rates missing or unclear',
};
/** Which part of the space page each reason points to (for "what to fix" links). */
export const SEND_BACK_REASON_SECTIONS: Record<(typeof SEND_BACK_REASONS)[number], string> = {
  photo_quality: 'photos',
  blurry_images: 'photos',
  more_photos: 'photos',
  address_unclear: 'details',
  description_short: 'details',
  hours_wrong: 'hours',
  equipment_incomplete: 'equipment',
  rules_unclear: 'rules',
  rates_unclear: 'rates',
};
export const REVIEW_NOTE_MAX = 1000;
export const MAX_OWNER_NOTES_PER_DAY = 20;

// ---------------------------------------------------------------- closing a space (sold / no longer renting)
export const CLOSE_REASONS = ['sold', 'not_renting', 'other'] as const;
export const CLOSE_REASON_LABELS: Record<(typeof CLOSE_REASONS)[number], string> = {
  sold: 'Sold the space',
  not_renting: 'No longer renting it out',
  other: 'Other reason',
};

/** Razorpay's usual fee: 2% + 18% GST = 2.36% of each payment, in basis points (for estimates on admin screens). */
export const RAZORPAY_FEE_BPS = 236;

// ---------------------------------------------------------------- "space not ready" disputes
export const DISPUTE_ISSUES = ['not_clean', 'previous_group', 'no_access', 'equipment', 'other'] as const;
export const DISPUTE_ISSUE_LABELS: Record<(typeof DISPUTE_ISSUES)[number], string> = {
  not_clean: 'Not cleaned',
  previous_group: 'Previous group still there',
  no_access: 'Locked or no access',
  equipment: 'Equipment missing or broken',
  other: 'Something else',
};
export const DISPUTE_STATUSES = ['open', 'upheld', 'partial', 'rejected'] as const;
/** Customers can report from 15 minutes before to 30 minutes after the start (decision 2026-12-12). */
export const DISPUTE_WINDOW_BEFORE_MINUTES = 15;
export const DISPUTE_WINDOW_AFTER_MINUTES = 30;
export const MIN_DISPUTE_PHOTOS = 1;
export const MAX_DISPUTE_PHOTOS = 3;
/** 3 upheld (or partly upheld) disputes in 90 days suspend the space for review. */
export const DISPUTE_STRIKE_LIMIT = 3;
export const DISPUTE_STRIKE_DAYS = 90;
/** Owner terms (cleaning & readiness), accepted when sending a space for review. Bump when the text changes. */
export const OWNER_TERMS_VERSION = '2026-12-12';

/** "Pricing & offers" terms, accepted when saving expected rates. Bump when the text changes. */
export const PRICING_TERMS_VERSION = '2026-12-12';

// ---------------------------------------------------------------- owner & property verification
export const PROPERTY_ID_TYPES = ['aadhaar', 'pan', 'passport', 'driving_licence', 'voter_id'] as const;
export const PROPERTY_ID_TYPE_LABELS: Record<(typeof PROPERTY_ID_TYPES)[number], string> = {
  aadhaar: 'Aadhaar card',
  pan: 'PAN card',
  passport: 'Passport',
  driving_licence: 'Driving licence',
  voter_id: 'Voter ID',
};
export const OWNERSHIP_TYPES = ['owns', 'rents'] as const;
export const OWNERSHIP_LABELS: Record<(typeof OWNERSHIP_TYPES)[number], string> = {
  owns: 'I own the property',
  rents: 'I rent or lease the property',
};
/** Files the owner uploads ("visit_photo" is added by our team during the site visit). */
export const PROPERTY_DOC_KINDS = ['id_front', 'id_back', 'index_ii', 'sale_deed', 'rent_agreement', 'noc', 'electricity_bill', 'walkthrough'] as const;
export const PROPERTY_FILE_KINDS = [...PROPERTY_DOC_KINDS, 'visit_photo'] as const;
export const PROPERTY_DOC_LABELS: Record<(typeof PROPERTY_FILE_KINDS)[number], string> = {
  id_front: 'ID card (front)',
  id_back: 'ID card (back)',
  index_ii: 'Index II (property registration)',
  sale_deed: 'Sale deed',
  rent_agreement: 'Rent or lease agreement',
  noc: 'NOC from the property owner',
  electricity_bill: 'Electricity bill (last 3 months)',
  walkthrough: 'Walkthrough video',
  visit_photo: 'Site visit photo',
};
export const PROPERTY_VERIFICATION_STATUSES = ['not_started', 'submitted', 'verified', 'changes_requested'] as const;
/** What our team ticks before verifying. */
export const PROPERTY_CHECKLIST = ['id_name_matches', 'property_docs_match', 'bill_recent_matches', 'video_matches_photos', 'site_visit_done'] as const;
export const PROPERTY_CHECKLIST_LABELS: Record<(typeof PROPERTY_CHECKLIST)[number], string> = {
  id_name_matches: 'Name on the ID matches the account',
  property_docs_match: 'Name and address on the property documents match the space',
  bill_recent_matches: 'Electricity bill is recent and for this address',
  video_matches_photos: 'Walkthrough video shows the same place as the photos',
  site_visit_done: 'Site visit done: the space exists at this address',
};
/** Reasons to send the documents back. */
export const PROPERTY_REASONS = ['id_unclear', 'name_mismatch', 'property_docs_missing', 'noc_missing', 'bill_old', 'address_mismatch', 'video_unclear', 'site_visit_failed'] as const;
export const PROPERTY_REASON_LABELS: Record<(typeof PROPERTY_REASONS)[number], string> = {
  id_unclear: 'ID card is unclear or cut off',
  name_mismatch: 'Name on the ID does not match',
  property_docs_missing: 'Property documents missing or unclear',
  noc_missing: 'NOC from the property owner missing',
  bill_old: 'Electricity bill is older than 3 months',
  address_mismatch: 'Address on the documents does not match the space',
  video_unclear: 'Walkthrough video unclear (show the signboard and the space)',
  site_visit_failed: 'Site visit could not confirm the space',
};
/** Spaces already live get 14 days to verify; files are deleted 90 days after a space closes. */
export const PROPERTY_GRACE_DAYS = 14;
export const PROPERTY_DOC_RETENTION_DAYS = 90;
export const WALKTHROUGH_MIN_SECONDS = 30;
export const WALKTHROUGH_MAX_SECONDS = 90;
export const MAX_DOC_BYTES = 10 * 1024 * 1024;

// ---------------------------------------------------------------- damage claims (owner -> Elite Spaces -> customer)
export const DAMAGE_STATUSES = ['with_team', 'with_customer', 'accepted', 'disputed', 'rejected', 'not_liable', 'liable', 'paid'] as const;
/** Owner reports within 24 h of the booking end; customer replies within 48 h of our forwarding (decisions 2026-12-12). */
export const DAMAGE_REPORT_HOURS = 24;
export const DAMAGE_REPLY_HOURS = 48;
export const MAX_DAMAGE_CLAIM_PAISE = 2_500_000; // Rs 25,000
export const MIN_DAMAGE_CLAIM_PAISE = 10_000; // Rs 100
export const MAX_DAMAGE_PHOTOS = 5;
export const MAX_CHECKIN_PHOTOS = 5;
/** Customers can add check-in photos during the first 30 minutes of the booking (and 15 minutes before). */
export const CHECKIN_WINDOW_AFTER_MINUTES = 30;
/** 2 liable claims in 90 days flag a customer; 3 rejected claims in 90 days flag an owner. */
export const DAMAGE_CUSTOMER_FLAG_LIMIT = 2;
export const DAMAGE_OWNER_FLAG_LIMIT = 3;
export const DAMAGE_FLAG_DAYS = 90;

// ---------------------------------------------------------------- refundable security deposit
/** Rs 1,000 by default; admins can set 0 to Rs 50,000 per space. Refunded 48 h after the end when no damage is reported. */
export const DEFAULT_DEPOSIT_PAISE = 100_000;
export const MAX_DEPOSIT_PAISE = 5_000_000;
export const DEPOSIT_RELEASE_HOURS = 48;
