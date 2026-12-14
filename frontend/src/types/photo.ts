import type { PlaceRef } from './location';

export type PhotoSource = 'local' | 'immich';

export const MediaType = {
  IMAGE: 'image',
  VIDEO: 'video',
} as const;

export type MediaType = typeof MediaType[keyof typeof MediaType];

export type Photo = {
  id: number;
  tripId: number;
  source: PhotoSource;
  mediaType: MediaType;
  immichAssetId: string | null;
  googlePhotosId?: string | null; // set when the photo was imported from Google Photos
  localPath: string | null;
  thumbnailPath: string | null;
  duration: number | null; // Video duration in seconds
  caption: string | null;
  takenAt: string | null;
  /** Starred by the owner; the favorites form the trip highlight set. */
  isFavorite?: boolean;
  latitude: number | null;
  longitude: number | null;
  /** The place the photo was taken at (a place of the same trip), or null. */
  locationId?: number | null;
  location?: PlaceRef | null;
  createdAt: string;
  updatedAt: string;
  albums?: {
    album: {
      id: number;
      name: string;
    };
  }[];
};

// Note: Location, Activity, and Lodging associations are handled via EntityLink system, not direct FKs
export type PhotoAlbum = {
  id: number;
  tripId: number;
  name: string;
  description: string | null;
  coverPhotoId: number | null;
  /** Linked Immich album (manual sync); null when the album is not linked. */
  immichAlbumId?: string | null;
  immichAlbumSyncedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  coverPhoto?: Photo;
  _count?: {
    photos: number;
    photoAssignments: number;
  };
};

export type AlbumWithPhotos = PhotoAlbum & {
  photos: {
    photo: Photo;
    addedAt: string;
  }[];
  hasMore?: boolean;
  total?: number;
};

export type UploadPhotoInput = {
  tripId: number;
  caption?: string;
  takenAt?: string;
  latitude?: number;
  longitude?: number;
  locationId?: number | null;
};

export type LinkImmichPhotoInput = {
  tripId: number;
  locationId?: number | null;
  immichAssetId: string;
  mediaType?: MediaType;
  duration?: number | null;
  caption?: string;
  takenAt?: string;
  latitude?: number;
  longitude?: number;
};

export type UpdatePhotoInput = {
  caption?: string | null;
  takenAt?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  isFavorite?: boolean;
  /** Null clears the place. */
  locationId?: number | null;
};

// Note: Location, Activity, and Lodging associations are handled via EntityLink system, not direct FKs
export type CreateAlbumInput = {
  tripId: number;
  name: string;
  description?: string;
  coverPhotoId?: number;
};

// Note: Location, Activity, and Lodging associations are handled via EntityLink system, not direct FKs
export type UpdateAlbumInput = {
  name?: string;
  description?: string | null;
  coverPhotoId?: number | null;
};

export type AddPhotosToAlbumInput = {
  photoIds: number[];
};

export type AlbumWithTrip = PhotoAlbum & {
  trip: {
    id: number;
    title: string;
    startDate: string | null;
    endDate: string | null;
    tagAssignments?: {
      tag: {
        id: number;
        name: string;
        color: string;
        textColor: string;
      };
    }[];
  };
};

export type AllAlbumsResponse = {
  albums: AlbumWithTrip[];
  totalAlbums: number;
  totalPhotos: number;
  tripCount: number;
  hasMore: boolean;
};
