/**
 * Response shapes of `GET /api/trips/:tripId/cities`: a trip's places grouped by the city they
 * sit in, each with the items that point at it. Dates are ISO strings (date-only values such as
 * a journal entry's day are `YYYY-MM-DD`).
 */

/** Photos shown as thumbnails per place. */
export const CITY_PLACE_PHOTO_PREVIEW_COUNT = 4;

export interface TripCityPlaceInfo {
  id: number;
  parentId: number | null;
  name: string;
  address: string | null;
  city: string | null;
  countryCode: string | null;
  latitude: number | null;
  longitude: number | null;
  categoryId: number | null;
  isFavorite: boolean;
  excludeFromMap: boolean;
}

export interface TripCityActivity {
  id: number;
  name: string;
  category: string | null;
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  timezone: string | null;
}

export interface TripCityLodging {
  id: number;
  name: string;
  type: string;
  checkInDate: string;
  checkOutDate: string;
  timezone: string | null;
}

export interface TripCityCustomItem {
  id: number;
  name: string;
  typeId: number | null;
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  timezone: string | null;
}

export interface TripCityFoodLogEntry {
  id: number;
  restaurantName: string;
  dish: string;
  rating: number;
  activityId: number | null;
  /** The day the meal belongs to, `YYYY-MM-DD`, or null for an undated meal. */
  date: string | null;
  createdAt: string;
}

export interface TripCityJournalEntry {
  id: number;
  title: string | null;
  /** `YYYY-MM-DD`, or null for a trip-level entry. */
  date: string | null;
  entryType: string;
  mood: string | null;
}

export interface TripCityTransportation {
  id: number;
  type: string;
  /** Which end(s) of the journey are at this place. */
  roles: Array<'start' | 'end'>;
  startLocationText: string | null;
  endLocationText: string | null;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  startTimezone: string | null;
  endTimezone: string | null;
  status: string;
}

export interface TripCityPlace {
  place: TripCityPlaceInfo;
  /** True when no item (activity, lodging, custom item, food log, journal, transport, photo) points at the place. */
  saved: boolean;
  /** Earliest dated item at this place (ISO), or null when it has none. */
  firstDate: string | null;
  activities: TripCityActivity[];
  lodgings: TripCityLodging[];
  customItems: TripCityCustomItem[];
  foodLogEntries: TripCityFoodLogEntry[];
  journalEntries: TripCityJournalEntry[];
  transportation: TripCityTransportation[];
  photoCount: number;
  /** Up to four photo ids (oldest first) for thumbnails. */
  photoIds: number[];
}

export interface TripCityGroup {
  /** Stable key of the group: `<countryCode or "">|<lower-case city or "">`. */
  key: string;
  /** Null for the "Other" group: places whose city is unknown. Always last. */
  city: string | null;
  countryCode: string | null;
  /** Earliest dated item in the group (ISO), or null. */
  firstDate: string | null;
  /** Number of items (everything but the places themselves and photos) in the group. */
  itemCount: number;
  photoCount: number;
  /** Places with items first (by first date), then saved places (by name). */
  places: TripCityPlace[];
}

export interface TripCitiesResponse {
  /** In order of first appearance in the trip timeline; the unknown-city group is last. */
  cities: TripCityGroup[];
}
