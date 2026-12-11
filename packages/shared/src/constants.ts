export const BOOKING_STATUSES = ['held', 'awaiting_owner', 'confirmed', 'completed', 'cancelled', 'refunded', 'no_show'] as const;
export const SPACE_TYPES = ['dance', 'music', 'podcast', 'photo', 'fitness', 'workshop', 'other'] as const;
export const CANCELLATION_POLICIES = ['flexible', 'moderate', 'strict'] as const;
export const LANGUAGES = ['en', 'hi', 'mr'] as const;
/** Days between asking to delete an account and the data being removed. Signing in during this time cancels it. */
export const ACCOUNT_DELETION_GRACE_DAYS = 14;
/**
 * Cities we list studios in. Pune only for now; Mumbai and Bengaluru come later.
 * Adding a city here also needs its areas added in Admin → Areas. Forms show a city
 * dropdown and "cities you can travel to" again on their own once there is more than one.
 */
export const CITIES = ['Pune'] as const;

export const SPACE_STATUSES = ['draft', 'pending_review', 'verified', 'suspended'] as const;

/** Admin permissions. `admins.manage` makes someone a super admin (can manage other admins). */
export const ADMIN_PERMISSIONS = ['studios.manage', 'studios.review', 'areas.manage', 'owners.manage', 'talent.manage', 'talent.kyc', 'safety.manage', 'support.manage', 'payments.manage', 'admins.manage'] as const;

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
/** Unexpired holds one user may have at the same time. */
export const MAX_ACTIVE_HOLDS_PER_USER = 3;
/** Platform commission, deducted from the studio payout (renter pays the listed price). Assumption: confirm before launch. */
export const COMMISSION_PERCENT = 15;
