export const BOOKING_STATUSES = ['held', 'awaiting_owner', 'confirmed', 'completed', 'cancelled', 'refunded', 'no_show'] as const;
export const SPACE_TYPES = ['dance', 'music', 'podcast', 'photo', 'fitness', 'workshop', 'other'] as const;
export const CANCELLATION_POLICIES = ['flexible', 'moderate', 'strict'] as const;
export const LANGUAGES = ['en', 'hi', 'mr'] as const;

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
