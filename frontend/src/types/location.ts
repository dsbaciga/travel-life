export type Location = {
  id: number;
  tripId: number;
  parentId: number | null;
  name: string;
  address: string | null;
  /** ISO 3166-1 alpha-2 country of the place, or null when it could not be determined. */
  countryCode?: string | null;
  /** The city the place is in (what the by-city view groups on), or null when unknown. */
  city?: string | null;
  latitude: number | null;
  longitude: number | null;
  categoryId: number | null;
  visitDatetime: string | null;
  visitDurationMinutes: number | null;
  notes: string | null;
  isFavorite: boolean;
  /** 1-5 stars, or null when not rated. Everyone on the trip sees it; it is not on the public page. */
  rating?: number | null;
  /** When true, the location is hidden from trip maps and excluded from auto-fit bounds/zoom. */
  excludeFromMap: boolean;
  /** Raw OpenStreetMap `opening_hours` string, e.g. "Mo-Fr 09:00-17:00; Su off". */
  openingHours: string | null;
  /** 'osm' when auto-populated from OpenStreetMap, 'manual' when the user typed it in. */
  openingHoursSource: string | null;
  /** IANA timezone of the place. Opening hours are wall-clock times in this zone. */
  timezone: string | null;
  createdAt: string;
  updatedAt: string;
  category?: LocationCategory | null;
  parent?: {
    id: number;
    name: string;
  } | null;
  children?: {
    id: number;
    name: string;
    latitude: number | null;
    longitude: number | null;
    visitDatetime: string | null;
    category?: LocationCategory | null;
  }[];
  trip?: {
    id: number;
    title: string;
    startDate: string | null;
    endDate: string | null;
  } | null;
};

/** The place an item points at, as embedded in item responses (activity, stay, photo, journal entry...). */
export type PlaceRef = {
  id: number;
  name: string;
  city?: string | null;
  countryCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
};

export type LocationCategory = {
  id: number;
  userId: number | null;
  name: string;
  icon: string | null;
  color: string | null;
  isDefault: boolean;
  createdAt: string;
};

export type CreateLocationInput = {
  tripId: number;
  parentId?: number | null;
  name: string;
  address?: string;
  /** ISO alpha-2 from the geocoder. Omit it and the backend derives the country from the address. */
  countryCode?: string | null;
  /** City from the geocoder. Omit it and the backend derives it from the address. */
  city?: string | null;
  latitude?: number;
  longitude?: number;
  /** Google's id for the place, when it came from a Google search or Maps link. */
  googlePlaceId?: string | null;
  categoryId?: number;
  visitDatetime?: string;
  visitDurationMinutes?: number;
  notes?: string;
  rating?: number | null;
  excludeFromMap?: boolean;
  openingHours?: string;
  timezone?: string;
};

export type UpdateLocationInput = Omit<Partial<CreateLocationInput>, 'tripId' | 'parentId' | 'categoryId' | 'openingHours' | 'timezone'> & {
  parentId?: number | null;
  categoryId?: number | null;
  isFavorite?: boolean;
  /** Send null to clear, which also re-enables automatic population from OpenStreetMap. */
  openingHours?: string | null;
  timezone?: string | null;
};
