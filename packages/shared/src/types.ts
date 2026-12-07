import { BOOKING_STATUSES, CANCELLATION_POLICIES, SPACE_TYPES } from './constants';

export type BookingStatus = (typeof BOOKING_STATUSES)[number];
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
