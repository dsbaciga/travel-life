/** `GET /api/places/food`: food and drink near a point (OpenStreetMap, through Overpass). */
export interface NearbyFoodPlace {
  id: string;
  name: string;
  category: string;
  cuisine: string[];
  latitude: number;
  longitude: number;
  /** Metres from the point searched around. */
  distanceMeters: number;
  /** Raw OSM `opening_hours`. */
  openingHours: string | null;
  address: string | null;
}

export interface NearbyFoodResponse {
  places: NearbyFoodPlace[];
}
