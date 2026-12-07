import { BOOKING_STATUSES, SPACE_TYPES } from './constants';

export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export type SpaceType = (typeof SPACE_TYPES)[number];

export interface SpaceSummary {
  id: number;
  name: string;
  locality: string;
  spaceType: SpaceType;
  pricePerHourPaise: number;
  ratingAvg: number | null;
  photoUrl: string | null;
}
