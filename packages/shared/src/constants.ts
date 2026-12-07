export const BOOKING_STATUSES = ['held', 'awaiting_owner', 'confirmed', 'completed', 'cancelled', 'refunded', 'no_show'] as const;
export const SPACE_TYPES = ['dance', 'music', 'podcast', 'photo', 'fitness', 'workshop', 'other'] as const;
export const CANCELLATION_POLICIES = ['flexible', 'moderate', 'strict'] as const;
export const LANGUAGES = ['en', 'hi', 'mr'] as const;
export const SPACE_STATUSES = ['draft', 'pending_review', 'verified', 'suspended'] as const;

/** Admin permissions. `admins.manage` makes someone a super admin (can manage other admins). */
export const ADMIN_PERMISSIONS = ['studios.manage', 'studios.review', 'areas.manage', 'owners.manage', 'admins.manage'] as const;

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
