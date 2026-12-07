import { ADMIN_PERMISSIONS, BOOKING_STATUSES, CANCELLATION_POLICIES, SPACE_STATUSES, SPACE_TYPES } from './constants';

export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export type SpaceStatus = (typeof SPACE_STATUSES)[number];
export type SpaceType = (typeof SPACE_TYPES)[number];
export type CancellationPolicy = (typeof CANCELLATION_POLICIES)[number];

/** Times in API responses are ISO 8601 strings in UTC; money is integer paise. */
export interface SpaceSummary {
  id: number;
  slug: string;
  name: string;
  locality: string;
  spaceType: SpaceType;
  pricePerHourPaise: number;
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
  city: string;
  minBookingMinutes: number;
  bufferMinutes: number;
  cancellationPolicy: CancellationPolicy;
  photos: { url: string }[];
  equipment: { name: string; quantity: number }[];
  rules: string[];
  openingHours: OpeningHours[];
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
  status: BookingStatus;
  holdExpiresAt: string | null;
  createdAt: string;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
}

/** A space as its owner (or an admin) sees it, in any status. */
export interface OwnerSpace extends SpaceDetail {
  status: SpaceStatus;
  /** Admin's reason when a listing was sent back to draft. */
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSpace extends OwnerSpace {
  owner: { id: number; name: string | null; phone: string };
}

export interface AvailabilityBlock {
  id: number;
  spaceId: number;
  startsAt: string;
  endsAt: string;
  reason: string | null;
}

/** A booking in the owner's calendar. Renter phone is withheld until payments confirm bookings. */
export interface OwnerBooking extends BookingView {
  renter: { name: string | null };
}

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export interface Locality {
  id: number;
  name: string;
  city: string;
}

export interface AdminLocality extends Locality {
  isActive: boolean;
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
  permissions: AdminPermission[];
}

export interface AdminDashboard {
  studios: Record<'draft' | 'pending_review' | 'verified' | 'suspended', number>;
  areas: number;
  owners: number;
  upcomingBookings: number;
}
