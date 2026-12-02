import type { PlaceRef } from './location';

export const FOOD_RATINGS = [1, 2, 3, 4, 5] as const;

/** The subset of a trip Photo needed to show it on a food log entry. */
export type FoodLogPhoto = {
  id: number;
  source: string;
  mediaType: string;
  immichAssetId: string | null;
  localPath: string | null;
  thumbnailPath: string | null;
  caption: string | null;
};

/** Most photos one entry can carry; mirrors the backend cap. */
export const MAX_FOOD_PHOTOS = 12;

export type FoodLogEntry = {
  id: number;
  tripId: number;
  activityId: number | null;
  locationId: number | null;
  /** The place the meal was at, when the server sends it. */
  location?: PlaceRef | null;
  restaurantName: string;
  dish: string;
  /** 1-5 */
  rating: number;
  notes: string | null;
  orderAgain: boolean;
  /** Calendar day the meal belongs to (date-only, UTC midnight), or null when not tied to a day. */
  date: string | null;
  /** Attached photos in display order. */
  photos: FoodLogPhoto[];
  createdAt: string;
  updatedAt: string;
};

/** An Immich asset to attach to an entry; the server links it to the trip first. */
export type FoodLogImmichAssetInput = {
  immichAssetId: string;
  takenAt?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

export type FoodLogEntryWithTrip = FoodLogEntry & {
  trip: { id: number; title: string; timezone: string | null };
};

export type CreateFoodLogEntryInput = {
  restaurantName: string;
  dish: string;
  rating: number;
  notes?: string | null;
  orderAgain?: boolean;
  /** `YYYY-MM-DD` calendar day, or null to clear it. */
  date?: string | null;
  activityId?: number | null;
  locationId?: number | null;
};

export type UpdateFoodLogEntryInput = Partial<CreateFoodLogEntryInput>;

export type FoodLogSearchFilters = {
  minRating?: number;
  orderAgain?: boolean;
  q?: string;
};
