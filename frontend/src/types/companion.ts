export interface Companion {
  id: number;
  name: string;
  email?: string | null;
  phone?: string | null;
  notes?: string | null;
  relationship?: string | null;
  isMyself?: boolean;
  avatarUrl?: string | null;
  dietaryPreferences?: string[];
  /** Free-text medical detail printed on the trip's emergency card. */
  medicalNotes?: string | null;
  /** Allergy tags. Same shape as `dietaryPreferences`, but medical rather than chosen. */
  allergies?: string[];
  userId: number;
  createdAt: string;
  _count?: {
    tripAssignments: number;
  };
}

export interface CreateCompanionInput {
  name: string;
  email?: string;
  phone?: string;
  notes?: string;
  relationship?: string;
  dietaryPreferences?: string[];
  medicalNotes?: string;
  allergies?: string[];
}

export interface UpdateCompanionInput {
  name?: string;
  email?: string | null;
  phone?: string | null;
  notes?: string | null;
  relationship?: string | null;
  dietaryPreferences?: string[];
  medicalNotes?: string | null;
  /** Not nullable: the backing column is a non-nullable Json array, so "none" is `[]`. */
  allergies?: string[];
}

export interface CompanionDossierStats {
  tripCount: number;
  completedTripCount: number;
  totalDays: number;
  countryCount: number;
  cityCount: number;
  placeCount: number;
  photoCount: number;
  mealCount: number;
}

export interface CompanionDossierTrip {
  id: number;
  title: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
  tripType: string | null;
  tripTypeEmoji: string | null;
  countryCode: string | null;
  coverPhotoUrl: string | null;
  coverPhotoSource: string | null;
}

export interface CompanionDossierPlace {
  id: number;
  name: string;
  city: string | null;
  countryCode: string | null;
  latitude: number;
  longitude: number;
  rating: number | null;
  tripId: number;
  tripTitle: string;
}

export interface CompanionDossierTopPlace {
  id: number;
  name: string;
  city: string | null;
  countryCode: string | null;
  rating: number;
  tripId: number;
  tripTitle: string;
}

export interface CompanionDossierMeal {
  id: number;
  restaurantName: string;
  dish: string;
  rating: number | null;
  orderAgain: boolean;
  date: string | null;
  tripId: number;
  tripTitle: string;
}

export interface CompanionDossierPhoto {
  id: number;
  tripId: number;
  tripTitle: string;
  source: string;
  mediaType: string;
  immichAssetId: string | null;
  localPath: string | null;
  thumbnailPath: string | null;
  caption: string | null;
  takenAt: string | null;
  isFavorite: boolean;
}

export interface CompanionDossier {
  companion: Companion;
  stats: CompanionDossierStats;
  trips: CompanionDossierTrip[];
  places: CompanionDossierPlace[];
  topPlaces?: CompanionDossierTopPlace[];
  topMeals: CompanionDossierMeal[];
  recentPhotos: CompanionDossierPhoto[];
}

