import type { CustomerPrices } from './pricing';
import {
  PRICE_SLOTS,
  DAMAGE_STATUSES,
  PROPERTY_ID_TYPES,
  OWNERSHIP_TYPES,
  PROPERTY_FILE_KINDS,
  PROPERTY_VERIFICATION_STATUSES,
  PROPERTY_REASONS,
  PROPERTY_CHECKLIST,
  DISPUTE_ISSUES,
  DISPUTE_STATUSES,
  CLOSE_REASONS,
  SEND_BACK_REASONS,
  ADMIN_PERMISSIONS,
  CHECK_STATUSES,
  ID_TYPES,
  INCIDENT_OUTCOMES,
  INCIDENT_STATUSES,
  REPORT_CATEGORIES,
  REPORT_SUBJECTS,
  MEDIA_KINDS,
  SOCIAL_PLATFORMS,
  SOCIAL_STATUSES,
  SUPPORT_STATUSES,
  SUPPORT_TOPICS,
  BOOKING_STATUSES,
  CANCELLATION_POLICIES,
  CITIES,
  ENQUIRY_EVENT_TYPES,
  ENQUIRY_STATUSES,
  MATCH_STATUSES,
  EVENT_TYPES,
  GIG_APPLICATION_STATUSES,
  GIG_STATUSES,
  SPACE_STATUSES,
  SPACE_TYPES,
  TALENT_BADGES,
  TALENT_CATEGORIES,
  TALENT_STATUSES,
} from './constants';

export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export type SpaceStatus = (typeof SPACE_STATUSES)[number];
export type SpaceType = (typeof SPACE_TYPES)[number];
export type CancellationPolicy = (typeof CANCELLATION_POLICIES)[number];
export type City = (typeof CITIES)[number];

/** Times in API responses are ISO 8601 strings in UTC; money is integer paise. */
export interface SpaceSummary {
  id: number;
  slug: string;
  name: string;
  locality: string;
  city: string;
  /** Main activity (the first one ticked). */
  spaceType: SpaceType;
  /** Every activity the space suits (at least one, includes spaceType). */
  activities: SpaceType[];
  /** Carpet area in sq ft (null for older spaces not yet updated). */
  areaSqft: number | null;
  /** How many people the space seats. */
  capacity: number | null;
  /** Base price per hour (used for any slot without its own price). */
  pricePerHourPaise: number;
  /** Lowest hourly price of any slot ("From Rs X / hour"). */
  fromPricePerHourPaise: number;
  /** Owner & property checked by our team (ID, ownership documents, site visit). */
  verifiedSpace: boolean;
  ratingAvg: number | null;
  ratingCount: number;
  instantBook: boolean;
  lat: number | null;
  lng: number | null;
  photoUrl: string | null;
}

export interface OpeningHours {
  /** 0 = Sunday */
  weekday: number;
  /** Local time (Asia/Kolkata), "HH:MM" */
  open: string;
  close: string;
}

export interface SpaceDetail extends SpaceSummary {
  description: string | null;
  address: string;
  /** 6-digit pincode of the space (null for older spaces not yet updated). */
  pincode: string | null;
  minBookingMinutes: number;
  bufferMinutes: number;
  cancellationPolicy: CancellationPolicy;
  /** url is a full https link (older photos) or our path "/spaces/photos/<id>" for uploaded ones. */
  photos: { id: number; url: string }[];
  equipment: { name: string; quantity: number }[];
  rules: string[];
  openingHours: OpeningHours[];
  /** Refundable security deposit paid with every booking (0 = none). */
  depositPaise: number;
  /** Customer prices by slot set by Elite Spaces (paise). Missing slots use pricePerHourPaise. */
  prices: CustomerPrices;
}

export interface AvailabilitySlot {
  startsAt: string;
  endsAt: string;
  available: boolean;
}

export interface SpaceAvailability {
  spaceId: number;
  /** Local date (Asia/Kolkata), "YYYY-MM-DD" */
  date: string;
  slotMinutes: number;
  minBookingMinutes: number;
  slots: AvailabilitySlot[];
}

export interface BookingView {
  id: string; // public UUID, never the internal numeric id
  spaceId: number;
  spaceName: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  amountPaise: number;
  /** "Key and entry" note of the space: only while the booking is confirmed and not yet over, else null. */
  accessNote: string | null;
  /** Rescheduling: allowed now (confirmed, 24 h ahead, moves left, nothing pending), moves left, waiting request. */
  reschedule: {
    canReschedule: boolean;
    remaining: number;
    pending: { id: number; newStartsAt: string; newEndsAt: string; respondBy: string } | null;
  };
  status: BookingStatus;
  holdExpiresAt: string | null;
  createdAt: string;
  /** Short code the customer shows at the studio, e.g. ES-4K7P2A. */
  code: string;
  /** When Razorpay confirmed the payment (webhook), or null if not paid. */
  paidAt: string | null;
  /** Refund for a paid booking that was cancelled (customer and admin views only). */
  refund: BookingRefund | null;
  /** The customer's stars for this booking, if they reviewed it. */
  reviewRating: number | null;
  /** Completed, not reviewed yet, and still within the review window. */
  canReview: boolean;
  /** "Space not ready" report on this booking, if any. */
  dispute: { id: number; status: DisputeStatus } | null;
  /** True from 15 minutes before to 30 minutes after the start, when nothing was reported yet. */
  canReportIssue: boolean;
  /** Refundable deposit paid with this booking (customer and admin views). */
  depositPaise: number;
  /** Where the deposit is: held until 48 h after the end (or a damage decision), then refunded. */
  deposit: { status: 'held' | 'refund_pending' | 'refunded'; refundPaise: number | null; keptPaise: number } | null;
  /** A damage claim our team forwarded to the customer (customer view only). */
  damageClaimId: number | null;
  /** Check-in photos can be added now (15 min before to 30 min after the start). */
  canAddCheckinPhotos: boolean;
}

export interface BookingRefund {
  /** What the customer gets back. */
  amountPaise: number;
  /** Razorpay's fee; taken off this refund when feeChargedTo is 'customer'. */
  feePaise: number;
  feeChargedTo: 'customer' | 'owner';
  status: 'pending' | 'processed' | 'failed';
}

/** Shown before a customer cancels a paid booking. */
export interface CancelPreview {
  canCancel: boolean;
  /** Why it cannot be cancelled online (e.g. it has started). */
  reason: string | null;
  policy: CancellationPolicy;
  refundPercent: number;
  amountPaise: number;
  feePaise: number;
  refundPaise: number;
  /** The refundable deposit, always given back when cancelling (minus Razorpay's fee on it). */
  depositRefundPaise: number;
}

/** What the browser needs to open Razorpay Checkout for a held booking. */
export interface PaymentOrder {
  orderId: string;
  amountPaise: number;
  currency: 'INR';
  /** Razorpay public key; null when the fake Razorpay is used (development without keys). */
  keyId: string | null;
  isFake: boolean;
  bookingId: string;
  description: string;
  contact: string;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
}

/** A space as its owner (or an admin) sees it, in any status. */
/** A studio as its owner sees it: no price (Elite Spaces sets the price customers pay). */
export interface OwnerSpace extends Omit<SpaceDetail, 'pricePerHourPaise' | 'fromPricePerHourPaise' | 'prices' | 'depositPaise'> {
  status: SpaceStatus;
  /** "Key and entry": how customers get in. Customers see it only on a confirmed booking. */
  accessNote: string | null;
  /** What the owner expects to earn per slot. Only the owner and admins see these; never customers. */
  ownerRates: OwnerRate[];
  /** The owner accepted the current space owner terms (Cleaning & readiness). */
  ownerTermsAccepted: boolean;
  /** Owner & property verification (documents, walkthrough video, site visit). */
  propertyVerification: OwnerPropertyVerification;
  /** The owner accepted the current "Pricing & offers" terms (with their expected rates). */
  pricingTermsAccepted: boolean;
  /** Review conversation with our team, oldest first. */
  reviewHistory: SpaceReviewEntry[];
  /** Set while the owner has asked to close the space (and after it closed). */
  closeRequest: SpaceCloseRequest | null;
  /** Upcoming confirmed or requested bookings (closing waits for them). */
  upcomingBookings: number;
  /** Admin's reason when a listing was sent back to draft. */
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSpace extends OwnerSpace {
  /** Set by Elite Spaces; 0 until an admin sets it (a studio cannot go live without a price). */
  pricePerHourPaise: number;
  fromPricePerHourPaise: number;
  prices: CustomerPrices;
  depositPaise: number;
  /** The BG team member who sent it for final approval, and when (admins only). */
  bgVerified: { at: string; byName: string | null } | null;
  owner: { id: number; name: string | null; phone: string };
}

export interface AvailabilityBlock {
  id: number;
  spaceId: number;
  startsAt: string;
  endsAt: string;
  reason: string | null;
}

/**
 * A booking on one of the owner's studios. No amounts (owners are paid by Elite Spaces, not by customers)
 * and no customer contact details: the studio recognises the customer by first name and booking code.
 */
export interface OwnerBooking extends Omit<BookingView, 'amountPaise' | 'refund' | 'depositPaise' | 'deposit' | 'damageClaimId' | 'canAddCheckinPhotos'> {
  /** First name only. Owners never get the customer's phone, email or surname; contact goes through Elite Spaces. */
  renter: { firstName: string | null };
  /** The owner's own damage claim on this booking (if any), and whether one can still be reported (24 h after the end). */
  ownerDamageClaimId: number | null;
  canReportDamage: boolean;
  /** Requests only: the owner must answer before this time, or the request is declined automatically. */
  respondBy: string | null;
  cancelledBy: 'renter' | 'owner' | 'admin' | 'system' | null;
  cancelReason: string | null;
  /** The customer paid and is owed a refund (paid back in the payments step). */
  refundDue: boolean;
}

/** Owner dashboard overview. */
export interface OwnerDashboardSummary {
  requests: OwnerBooking[];
  today: OwnerBooking[];
  next7Days: number;
  studios: { id: number; name: string; status: SpaceStatus; instantBook: boolean; reviewNote: string | null }[];
}

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export interface Locality {
  id: number;
  name: string;
  city: string;
}

/** What a pincode gives the space form: its city, our areas linked to it, and an area to suggest (owners may change both). */
export interface PincodeLookup {
  pincode: string;
  city: string;
  postOffices: string;
  areas: Locality[];
  /** Our first linked area, else the main post office name; null if neither. */
  suggestedArea: string | null;
}

export interface AdminLocality extends Locality {
  isActive: boolean;
  /** Pincodes in this area (official India Post list); owners' pincodes pick the area from these. */
  pincodes: { pincode: string; postOffices: string }[];
  sortOrder: number;
  /** Studios using this area, by status. */
  studioCount: number;
  liveStudioCount: number;
}

export interface OwnerSummary {
  id: number;
  name: string | null;
  phone: string;
  studioCount: number;
}

export interface AdminUser {
  id: number;
  name: string | null;
  phone: string;
  roles: { id: number; name: string }[];
  /** Screens given to this person on top of their roles. */
  extraPermissions: AdminPermission[];
  /** Everything they may do: their roles' screens + extras. */
  permissions: AdminPermission[];
}

/** A named bundle of screen permissions (Role management). */
export interface AdminRole {
  id: number;
  name: string;
  description: string | null;
  /** Built-in roles keep their name and cannot be deleted. */
  builtin: boolean;
  /** The Super admin role: always every permission. */
  locked: boolean;
  permissions: AdminPermission[];
  memberCount: number;
}

export interface AdminDashboard {
  studios: Record<'draft' | 'pending_review' | 'bg_approved' | 'verified' | 'suspended', number>;
  areas: number;
  owners: number;
  upcomingBookings: number;
  publishedTalent: number;
  newEnquiries: number;
  talentToReview: number;
  /** Get Matched requests waiting for a shortlist, and how many are past their 6-working-hour promise. */
  openMatches: number;
  overdueMatches: number;
  /** Open gigs and applications waiting for a decision. */
  openGigs: number;
  gigApplications: number;
  /** Incidents not yet resolved, and how many are past their review time. */
  openIncidents: number;
  overdueIncidents: number;
  /** Customer care chats waiting for a reply from us, and how many nobody has answered yet. */
  supportWaiting: number;
  supportNew: number;
}

// ---------------------------------------------------------------- talent search

export type TalentCategory = (typeof TALENT_CATEGORIES)[number];
export type EventType = (typeof EVENT_TYPES)[number];
export type EnquiryEventType = (typeof ENQUIRY_EVENT_TYPES)[number];
export type TalentStatus = (typeof TALENT_STATUSES)[number];
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];

export type TalentBadge = (typeof TALENT_BADGES)[number];

/**
 * Public card. Golden rule: only stage name and first name, never the surname, contact details,
 * resume or links to the talent's own social accounts.
 */
export interface TalentSummary {
  id: number;
  slug: string;
  stageName: string | null;
  firstName: string;
  category: TalentCategory;
  city: string;
  headline: string;
  badge: TalentBadge;
  experienceYears: number | null;
  eventTypes: EventType[];
  startingPricePaise: number | null;
  /** 🛡️ Police verified (valid today). Needed for events with children. */
  policeVerified: boolean;
  /** Approved, watermarked cover photo (first portfolio photo). Fetch via the public media endpoint. */
  coverMediaId: number | null;
}

export interface TalentProfile extends TalentSummary {
  bio: string | null;
  languages: string | null;
  styles: string | null;
  /** Cities they travel to, besides their base city. */
  travelCities: string[];
  /** Top of the price range (startingPricePaise is the bottom). */
  priceMaxPaise: number | null;
  /** 1 = individual; more = group or team. */
  teamSize: number;
  pastEvents: string | null;
  /** Approved, watermarked portfolio items. */
  portfolio: PortfolioItem[];
}

export interface PortfolioItem {
  id: number;
  kind: 'photo' | 'video';
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
}

/** What admins see: everything, including private details. */
export interface AdminTalent extends TalentProfile {
  /** Full legal name. Admin-only. */
  legalName: string;
  status: TalentStatus;
  statusReason: string | null;
  statusChangedAt: string | null;
  /** Set when the talent registered themselves; null for admin-created profiles. */
  account: { id: number; phone: string } | null;
  agreementVersion: string | null;
  agreementAcceptedAt: string | null;
  resumeUrl: string | null;
  videos: { url: string; title: string | null }[];
  videoCount: number;
  contactPhone: string | null;
  contactEmail: string | null;
  consentAt: string | null;
  enquiryCount: number;
  /** Police verification valid until (local date), and the admin's note. */
  policeVerifiedUntil: string | null;
  policeNote: string | null;
  /** Number of emergency contacts (the contacts themselves are shown only to safety/verification admins). */
  emergencyContactCount: number;
  createdAt: string;
  updatedAt: string;
}

/** The signed-in talent's own profile, with what they may do next. */
export interface MyTalentProfile extends TalentProfile {
  legalName: string;
  status: TalentStatus;
  statusReason: string | null;
  contactEmail: string | null;
  resumeUrl: string | null;
  agreementVersion: string | null;
  agreementAcceptedAt: string | null;
  canEdit: boolean;
  canSubmit: boolean;
  /** For rejected profiles: the date (ISO) from which they can resubmit. */
  reapplyFrom: string | null;
  verification: TalentVerification;
  /** The talent's own portfolio items, in any status. */
  myPortfolio: TalentMediaItem[];
}

export type IdType = (typeof ID_TYPES)[number];
export type CheckStatus = (typeof CHECK_STATUSES)[number];
export type SocialStatus = (typeof SOCIAL_STATUSES)[number];
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];
export type MediaKind = (typeof MEDIA_KINDS)[number];

/** Verification state shown to the talent themselves and to admins. Never public. */
export interface TalentVerification {
  kyc: { status: CheckStatus; idType: IdType | null; idLast4: string | null; note: string | null };
  audition: { status: CheckStatus; note: string | null };
  social: { status: SocialStatus; code: string | null; platform: SocialPlatform | null; handle: string | null; note: string | null };
}

/** An uploaded file as admins see it (the file itself is fetched separately, with a permission check). */
export interface TalentMediaItem {
  id: number;
  kind: MediaKind;
  mimeType: string;
  sizeBytes: number;
  durationSeconds: number | null;
  status: 'processing' | 'pending' | 'approved' | 'rejected' | 'failed' | 'replaced';
  reviewNote: string | null;
  /** Videos only: kept out of the Showcase feed by an admin. */
  showcaseHidden: boolean;
  createdAt: string;
}

export interface AdminTalentVerification extends TalentVerification {
  media: TalentMediaItem[];
  /** Every portfolio item in any status, for review. */
  portfolio: TalentMediaItem[];
}

export interface TalentEnquiry {
  id: number;
  talent: { id: number; displayName: string; legalName: string; slug: string; category: TalentCategory };
  user: { id: number; name: string | null; phone: string };
  eventType: EnquiryEventType;
  eventDate: string | null;
  /** Local time "HH:MM". */
  eventTime: string | null;
  durationMinutes: number | null;
  city: string | null;
  venue: string | null;
  guests: number | null;
  involvesMinors: boolean;
  budgetPaise: number | null;
  /** The customer's requirements. */
  message: string | null;
  status: EnquiryStatus;
  adminNote: string | null;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------- Get Matched

export type MatchStatus = (typeof MATCH_STATUSES)[number];

export interface MatchBrief {
  categories: TalentCategory[];
  eventType: EnquiryEventType;
  /** Local date "YYYY-MM-DD" */
  eventDate: string;
  /** Local time "HH:MM" */
  eventTime: string | null;
  durationMinutes: number | null;
  city: string;
  venue: string | null;
  guests: number | null;
  /** The event involves children: only police-verified talent. */
  involvesMinors: boolean;
  budgetMinPaise: number | null;
  budgetMaxPaise: number | null;
  style: string | null;
  mood: string | null;
  notes: string | null;
}

/** A shortlisted talent as the customer sees it: public information only. */
export interface MatchPick {
  talent: TalentSummary | null;
  /** false if the talent is no longer visible (e.g. paused); they cannot be picked then. */
  available: boolean;
  note: string | null;
  availabilityConfirmed: boolean;
}

export interface MatchRequest extends MatchBrief {
  id: number;
  status: MatchStatus;
  dueAt: string;
  customerComment: string | null;
  adminNote: string | null;
  shortlist: MatchPick[];
  pickedTalentId: number | null;
  createdAt: string;
}

export interface AdminMatchRequest extends MatchRequest {
  customer: { id: number; name: string | null; phone: string };
  overdue: boolean;
  /** Admin view of the shortlist (talent id and public name, even if no longer public). */
  shortlistAdmin: { talentId: number; displayName: string; slug: string; note: string | null; availabilityConfirmed: boolean }[];
}

// ---------------------------------------------------------------- Open gigs board

export type GigStatus = (typeof GIG_STATUSES)[number];
export type GigApplicationStatus = (typeof GIG_APPLICATION_STATUSES)[number];

/** What talent see: event details only. Never the customer and (decision 2026-12-09) never the budget. */
export interface TalentGig {
  id: number;
  title: string;
  categories: TalentCategory[];
  eventType: EnquiryEventType;
  eventDate: string;
  eventTime: string | null;
  durationMinutes: number | null;
  city: string;
  area: string | null;
  guests: number | null;
  involvesMinors: boolean;
  requirements: string | null;
  applyBy: string;
  status: GigStatus;
  myApplication: { pricePaise: number; message: string | null; available: boolean; status: GigApplicationStatus } | null;
}

export interface GigApplication {
  id: number;
  talent: { id: number; displayName: string; slug: string; badge: TalentBadge; category: TalentCategory; isPublic: boolean };
  pricePaise: number;
  message: string | null;
  available: boolean;
  status: GigApplicationStatus;
  createdAt: string;
}

export interface AdminGig extends Omit<TalentGig, 'myApplication'> {
  budgetMinPaise: number | null;
  budgetMaxPaise: number | null;
  matchRequestId: number | null;
  applicationCount: number;
  applications: GigApplication[];
  createdAt: string;
}

// ---------------------------------------------------------------- Showcase feed

/** A short, approved, watermarked performance video in the feed. Public talent data only. */
export interface ShowcaseItem {
  mediaId: number;
  talent: TalentSummary;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  likeCount: number;
  /** For the signed-in viewer (false when signed out). */
  liked: boolean;
  saved: boolean;
  createdAt: string;
}

// ---------------------------------------------------------------- Safety: reports and incidents

export type ReportCategory = (typeof REPORT_CATEGORIES)[number];
export type ReportSubject = (typeof REPORT_SUBJECTS)[number];
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];
export type IncidentOutcome = (typeof INCIDENT_OUTCOMES)[number];

/** What the reporter sees about their own report: status only, never the action taken against anyone. */
export interface MyReport {
  id: number;
  category: ReportCategory;
  subjectType: ReportSubject;
  subjectLabel: string | null;
  status: 'received' | 'under_review' | 'resolved';
  createdAt: string;
}

export interface IncidentEvent {
  id: number;
  kind: 'reported' | 'note' | 'investigation_started' | 'resolved';
  note: string | null;
  actor: string | null;
  createdAt: string;
}

/** Safety team view. The reporter is confidential and appears only here. */
export interface AdminIncident {
  id: number;
  category: ReportCategory;
  isSafety: boolean;
  subjectType: ReportSubject;
  subjectId: number | null;
  subjectLabel: string | null;
  reporter: { id: number; name: string | null; phone: string };
  accusedUser: { id: number; name: string | null; phone: string; suspended: boolean; banned: boolean } | null;
  accusedTalent: { id: number; displayName: string; legalName: string; slug: string; status: string } | null;
  description: string;
  status: IncidentStatus;
  outcome: IncidentOutcome | null;
  policeReferred: boolean;
  dueAt: string;
  overdue: boolean;
  resolvedAt: string | null;
  createdAt: string;
  files: { id: number; mimeType: string; sizeBytes: number }[];
  events: IncidentEvent[];
}

/** A talent's emergency contact (private: the talent and safety/verification admins only). */
export interface EmergencyContact {
  name: string;
  relation: string;
  phone: string;
}

// ---------------------------------------------------------------- customer care chat
export type SupportTopic = (typeof SUPPORT_TOPICS)[number];
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

/** A chat message. Team replies show to customers as "Elite Spaces support"; staffName is only in the admin view. */
export interface SupportMessage {
  id: number;
  sender: 'user' | 'support' | 'system';
  body: string;
  createdAt: string;
  staffName?: string | null;
}

/** A customer's own chat. */
export interface SupportConversation {
  id: number;
  topic: SupportTopic;
  status: SupportStatus;
  /** Who wrote last: "support" means the team has replied and is waiting for the customer. */
  lastSender: 'user' | 'support';
  /** "support" when our team opened the chat (for example "Message owner" in the admin console). */
  startedBy: 'user' | 'support';
  lastMessageAt: string;
  lastMessage: string | null;
  unread: number;
  createdAt: string;
  closedAt: string | null;
}

/** Support team view of a chat. Phone is masked: customer care identifies people by name and last 4 digits. */
export interface AdminSupportConversation extends SupportConversation {
  user: { id: number; name: string | null; role: string; phoneLast4: string; talentId: number | null; joinedAt: string };
  assignedTo: { id: number; name: string | null } | null;
  /** The customer wrote last and is waiting for us. */
  waitingForUs: boolean;
  /** Nobody from the team has replied yet. */
  isNew: boolean;
}

/** Admin → Bookings: everything about a booking, including the customer's contact and the payment. */
export interface AdminBooking extends BookingView {
  spaceSlug: string;
  ownerName: string | null;
  customer: { name: string | null; phone: string };
  cancelledBy: 'renter' | 'owner' | 'admin' | 'system' | null;
  cancelReason: string | null;
  payment: { orderId: string; paymentId: string | null; status: 'created' | 'paid' | 'failed' | 'refunded'; feePaise: number | null; method: string | null } | null;
}

// ---------------------------------------------------------------- reviews

/** A public review: first name only (never the surname or contact). */
export interface Review {
  id: number;
  firstName: string | null;
  rating: number;
  comment: string | null;
  createdAt: string;
}

export interface OwnerReview extends Review {
  spaceId: number;
  spaceName: string;
}

export interface AdminReview extends OwnerReview {
  customer: { id: number; name: string | null };
  hidden: boolean;
  hiddenReason: string | null;
}

// ---------------------------------------------------------------- payouts

/** What an owner sees: only the weekly net payout and how many bookings it covers (never the customer price). */
export interface OwnerPayout {
  id: number;
  periodStart: string;
  periodEnd: string;
  bookingCount: number;
  netPaise: number;
  status: 'pending' | 'paid';
  paidAt: string | null;
  bankReference: string | null;
}

/** Admin → Payouts: the full calculation for one owner and week. */
export interface AdminPayout extends OwnerPayout {
  owner: { id: number; name: string | null; phone: string };
  grossPaise: number;
  commissionPaise: number;
  /** Razorpay fees charged to the studio this week. */
  feesPaise: number;
  /** Damage compensation collected for the owner this week (added to the payout). */
  damagePaise: number;
  calculatedAt: string;
}

// ---------------------------------------------------------------- in-app notifications (the bell)
/** One notification. Owner notifications never contain amounts, prices or customer contact details. */
export interface AppNotification {
  id: number;
  /** Event name, e.g. "booking_request" or "space_submitted". */
  kind: string;
  title: string;
  body: string;
  /** Website path to open, e.g. "/owner/bookings?tab=requests". */
  link: string | null;
  read: boolean;
  createdAt: string;
}

// ---------------------------------------------------------------- owner expected rates
export type PriceSlot = (typeof PRICE_SLOTS)[number];
/** An owner's expected earning for one slot, in paise (per hour, or per package for half_day/full_day). */
export interface OwnerRate {
  slot: PriceSlot;
  expectedPaise: number;
  maxDiscountPercent: number;
}

// ---------------------------------------------------------------- space review history
export type SendBackReason = (typeof SEND_BACK_REASONS)[number];
export interface SpaceReviewEntry {
  id: number;
  /** "team" for admins (owners never see which staff member). */
  by: 'owner' | 'team' | 'system';
  kind: 'submitted' | 'sent_back' | 'approved' | 'note' | 'suspended' | 'unsuspended'
    | 'close_requested' | 'close_cancelled' | 'close_approved' | 'close_declined' | 'closed'
    | 'bg_approved' | 'returned_to_bg';
  reasons: SendBackReason[];
  text: string | null;
  createdAt: string;
}

export type CloseReason = (typeof CLOSE_REASONS)[number];
export interface SpaceCloseRequest {
  reason: CloseReason;
  note: string | null;
  requestedAt: string;
  /** Set when our team approved; the space closes after its last upcoming booking. */
  approvedAt: string | null;
}

// ---------------------------------------------------------------- "space not ready" disputes
export type DisputeIssue = (typeof DISPUTE_ISSUES)[number];
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];
/** A dispute as the customer, the owner or an admin sees it. Owners never get amounts or contact details. */
export interface BookingDispute {
  id: number;
  bookingId: string;
  bookingCode: string;
  spaceId: number;
  spaceName: string;
  startsAt: string;
  endsAt: string;
  issue: DisputeIssue;
  note: string | null;
  ownerReply: string | null;
  ownerRepliedAt: string | null;
  status: DisputeStatus;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
  customerFirstName: string | null;
  files: { id: number; by: 'customer' | 'owner' }[];
  /** Customer and admin views only. */
  refundPaise?: number | null;
  amountPaise?: number;
}
/** Admin list/detail: adds who is involved. */
export interface AdminBookingDispute extends BookingDispute {
  customer: { name: string | null; phoneLast4: string };
  owner: { id: number; name: string | null };
  /** Upheld or partly upheld disputes for this space in the last 90 days (3 suspend it). */
  strikes: number;
}

// ---------------------------------------------------------------- owner & property verification
export type PropertyIdType = (typeof PROPERTY_ID_TYPES)[number];
export type OwnershipType = (typeof OWNERSHIP_TYPES)[number];
export type PropertyFileKind = (typeof PROPERTY_FILE_KINDS)[number];
export type PropertyVerificationStatus = (typeof PROPERTY_VERIFICATION_STATUSES)[number];
export type PropertyReason = (typeof PROPERTY_REASONS)[number];
export type PropertyChecklistItem = (typeof PROPERTY_CHECKLIST)[number];

/** What the owner sees: which documents are in, never the files' contents or anyone else's. */
export interface OwnerPropertyVerification {
  status: PropertyVerificationStatus;
  idType: PropertyIdType | null;
  idLast4: string | null;
  ownership: OwnershipType | null;
  /** Kinds already uploaded (latest of each). */
  uploaded: { kind: PropertyFileKind; uploadedAt: string; fileId: number }[];
  /** Documents can be changed now (draft space not yet sent, or our team asked for changes). */
  editable: boolean;
  /** The card's own "Send" is used (live spaces, or documents sent back); drafts send them with "Send for review". */
  sendSeparately: boolean;
  /** Kinds still needed before it can be sent. */
  missing: PropertyFileKind[];
  reasons: PropertyReason[];
  reviewNote: string | null;
  submittedAt: string | null;
  verifiedAt: string | null;
  /** Spaces already live: verify before this or the space is paused. */
  deadlineAt: string | null;
}

/** Admin (properties.verify): everything, with file links. */
export interface AdminPropertyVerification extends OwnerPropertyVerification {
  spaceId: number;
  spaceName: string;
  spaceStatus: SpaceStatus;
  address: string;
  locality: string;
  owner: { id: number; name: string | null; phoneLast4: string };
  files: { id: number; kind: PropertyFileKind; mimeType: string; sizeBytes: number; durationSeconds: number | null; uploadedAt: string }[];
  checklist: PropertyChecklistItem[];
  visit: { date: string | null; by: string | null; notes: string | null };
  verifiedBy: string | null;
  /** When the owner declared all documents are correct (on sending them). */
  declaredAt: string | null;
}

// ---------------------------------------------------------------- damage claims
export type DamageStatus = (typeof DAMAGE_STATUSES)[number];
/** What the owner sees: their claim and updates from our team only (never the customer's reply or details). */
export interface OwnerDamageClaim {
  id: number;
  bookingCode: string;
  spaceName: string;
  startsAt: string;
  endsAt: string;
  description: string | null;
  amountClaimedPaise: number;
  status: DamageStatus;
  decidedAmountPaise: number | null;
  decisionNote: string | null;
  createdAt: string;
  paidAt: string | null;
  files: { id: number; kind: 'photo' | 'bill' }[];
}
/** What the customer sees: only our team's message, the photos we chose to share, and their own reply. */
export interface CustomerDamageClaim {
  id: number;
  bookingId: string;
  bookingCode: string;
  spaceName: string;
  status: DamageStatus;
  teamMessage: string | null;
  amountClaimedPaise: number;
  responseDueAt: string | null;
  response: 'accept' | 'dispute' | null;
  note: string | null;
  decidedAmountPaise: number | null;
  decisionNote: string | null;
  paymentLinkUrl: string | null;
  paidAt: string | null;
  files: { id: number; by: 'owner' | 'customer' }[];
}
/** Admin (payments.manage): everything, including check-in photos and both sides. */
export interface AdminDamageClaim extends OwnerDamageClaim {
  bookingId: string;
  teamMessage: string | null;
  forwardedAt: string | null;
  responseDueAt: string | null;
  customerResponse: 'accept' | 'dispute' | null;
  customerNote: string | null;
  respondedAt: string | null;
  decidedAt: string | null;
  paymentLinkUrl: string | null;
  owner: { id: number; name: string | null; phoneLast4: string };
  customer: { id: number; name: string | null; phoneLast4: string; liableClaims90d: number };
  ownerRejectedClaims90d: number;
  adminFiles: { id: number; by: 'owner' | 'customer'; kind: 'photo' | 'bill'; mimeType: string; shared: boolean }[];
  checkinFiles: { id: number; createdAt: string }[];
}

/**
 * Closing statement of a closed space (owner and admins). Earnings are the owner's NET amounts (after refunds,
 * Elite Spaces' commission and fees charged to the space, plus damage compensation), month by month (India time),
 * counted the same way as weekly payouts. No customer prices, commission or customer details.
 */
export interface ClosingStatement {
  spaceId: number;
  name: string;
  address: string;
  locality: string;
  city: string;
  activities: SpaceType[];
  areaSqft: number | null;
  capacity: number | null;
  /** First time the space went live (null if it never did). */
  liveFrom: string | null;
  closedAt: string;
  closeReason: CloseReason | null;
  /** "YYYY-MM", oldest first; only months with something in them. */
  months: { month: string; bookings: number; earningsPaise: number }[];
  totalBookings: number;
  totalEarningsPaise: number;
}
