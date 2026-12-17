import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import AppTileLayer from './AppTileLayer';
import MapUnmountGuard from './map/MapUnmountGuard';
import { MapContainer, Marker, Popup, useMap } from 'react-leaflet';
import MarkerClusterGroup from '@changey/react-leaflet-markercluster';
import { LatLngBounds, LatLng, DivIcon } from 'leaflet';
import { useQuery } from '@tanstack/react-query';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import type { Photo } from '../types/photo';
import { getFullAssetUrl } from '../lib/config';
import { getAccessToken } from '../lib/axios';
import photoService from '../services/photo.service';
import Icon from './ui/Icon';
import LoadingSpinner from './LoadingSpinner';
import {
  usePhotoLocations,
  type PhotoWithResolvedLocation,
  type LocationSource,
  type LocationResolutionStats,
} from '../hooks/usePhotoLocations';

/**
 * Safely encode a URL for use in CSS url() context.
 * Uses encodeURI for safety, then escapes quotes to prevent breaking out of the url('...') wrapper.
 */
function safeUrlForCss(url: string): string {
  // encodeURI handles most special characters, then escape quotes for CSS context
  return encodeURI(url).replace(/'/g, '%27').replace(/"/g, '%22');
}

// Ring colors for different location sources (using Tailwind color values)
const SOURCE_RING_COLORS: Record<LocationSource, string> = {
  exif: '#3b82f6', // blue-500
  linked_location: '#f59e0b', // amber-500
  album_location: '#8b5cf6', // purple-500
};

interface PhotosMapViewProps {
  tripId: number;
  photos?: Photo[];
  onPhotoClick?: (photo: Photo) => void;
  showLegend?: boolean;
  /** When true, fetches ALL photos for the trip from the API instead of using the photos prop */
  fetchAllPhotos?: boolean;
  /** When true, fills its parent's height instead of using fixed responsive heights (parent must have a definite height) */
  fill?: boolean;
}

// Component to fit map bounds to markers
function MapBoundsHandler({ photos }: { photos: PhotoWithResolvedLocation[] }) {
  const map = useMap();

  useEffect(() => {
    if (photos.length === 0) return;

    const validPhotos = photos.filter((p) => p.resolvedLocation != null);
    if (validPhotos.length === 0) return;

    const bounds = new LatLngBounds(
      validPhotos.map(
        (p) => new LatLng(p.resolvedLocation!.latitude, p.resolvedLocation!.longitude)
      )
    );
    map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15, animate: false });
  }, [photos, map]);

  return null;
}

// Stats legend component
function LocationSourceLegend({ stats }: { stats: LocationResolutionStats }) {
  const hasAnyLocations = stats.exif > 0 || stats.linkedLocation > 0 || stats.albumLocation > 0;

  if (!hasAnyLocations) return null;

  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs tabular-nums text-slate dark:text-dusk-300 mb-3">
      {stats.exif > 0 && (
        <span className="flex items-center gap-1.5">
          <span
            className="w-3 h-3 rounded-full border-2"
            style={{ borderColor: SOURCE_RING_COLORS.exif }}
          />
          <span>{stats.exif} with GPS</span>
        </span>
      )}
      {stats.linkedLocation > 0 && (
        <span className="flex items-center gap-1.5">
          <span
            className="w-3 h-3 rounded-full border-2"
            style={{ borderColor: SOURCE_RING_COLORS.linked_location }}
          />
          <span>{stats.linkedLocation} linked to a place</span>
        </span>
      )}
      {stats.albumLocation > 0 && (
        <span className="flex items-center gap-1.5">
          <span
            className="w-3 h-3 rounded-full border-2 border-dashed"
            style={{ borderColor: SOURCE_RING_COLORS.album_location }}
          />
          <span>{stats.albumLocation} via album</span>
        </span>
      )}
      {stats.noLocation > 0 && (
        <span className="text-slate/70 dark:text-dusk-400">
          ({stats.noLocation} without a place)
        </span>
      )}
    </div>
  );
}

// Location source indicator for popup
function LocationSourceIndicator({ source, locationName }: { source: LocationSource; locationName?: string }) {
  switch (source) {
    case 'exif':
      return (
        <div className="flex items-center gap-1 text-xs text-gray-500 dark:text-dusk-400">
          <Icon name="camera" size={12} />
          <span>GPS from photo</span>
        </div>
      );
    case 'linked_location':
      return (
        <div className="flex items-center gap-1 text-xs text-gray-500 dark:text-dusk-400">
          <Icon name="place" size={12} />
          <span>Linked to {locationName || 'a place'}</span>
        </div>
      );
    case 'album_location':
      return (
        <div className="flex items-center gap-1 text-xs text-gray-500 dark:text-dusk-400">
          <Icon name="album" size={12} />
          <span>Album at {locationName || 'a place'}</span>
        </div>
      );
    default:
      return null;
  }
}

export default function PhotosMapView({
  tripId,
  photos: photosProp,
  onPhotoClick,
  showLegend = true,
  fetchAllPhotos = false,
  fill = false,
}: PhotosMapViewProps) {
  const [thumbnailCache, setThumbnailCache] = useState<Record<number, string>>({});
  const blobUrlsRef = useRef<string[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Fetch all photos when fetchAllPhotos is true
  const { data: allPhotosData, isLoading: isLoadingAllPhotos } = useQuery({
    queryKey: ['photos', tripId, 'all-for-map'],
    queryFn: async () => {
      // Fetch all photos without pagination limit
      // The API returns photos in batches, so we need to fetch all pages
      const allPhotos: Photo[] = [];
      let skip = 0;
      const take = 500; // Fetch in batches of 500
      let hasMore = true;

      while (hasMore) {
        const result = await photoService.getPhotosByTrip(tripId, { skip, take });
        allPhotos.push(...result.photos);
        hasMore = result.hasMore;
        skip += take;
      }

      return allPhotos;
    },
    enabled: fetchAllPhotos && tripId > 0,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });

  // Use fetched photos when fetchAllPhotos is true, otherwise use prop
  const photos = useMemo(() => {
    if (fetchAllPhotos) {
      return allPhotosData ?? [];
    }
    return photosProp ?? [];
  }, [fetchAllPhotos, allPhotosData, photosProp]);

  // Use the photo locations hook for resolution
  const { geotaggedPhotos, stats, isLoading: isLoadingLocations } = usePhotoLocations(tripId, photos);

  // Combined loading state
  const isLoading = isLoadingAllPhotos || isLoadingLocations;

  // Load thumbnails for Immich photos with proper cleanup
  useEffect(() => {
    // Cancel any in-flight requests from previous render
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = new AbortController();
    const { signal } = abortControllerRef.current;

    const loadThumbnails = async () => {
      const token = getAccessToken();
      if (!token) return;

      // Get current cache state via ref to avoid stale closure
      const currentCache = { ...thumbnailCache };
      const immichPhotos = geotaggedPhotos.filter(
        (p) => p.source === 'immich' && p.thumbnailPath && !currentCache[p.id]
      );

      if (immichPhotos.length === 0) return;

      // Load thumbnails in parallel batches of 5 for better performance
      const batchSize = 5;
      for (let i = 0; i < immichPhotos.length; i += batchSize) {
        if (signal.aborted) return;

        const batch = immichPhotos.slice(i, i + batchSize);
        const results = await Promise.allSettled(
          batch.map(async (photo) => {
            const fullUrl = getFullAssetUrl(photo.thumbnailPath);
            if (!fullUrl) return null;

            const response = await fetch(fullUrl, {
              headers: { Authorization: `Bearer ${token}` },
              signal,
            });

            if (!response.ok) return null;

            const blob = await response.blob();
            const blobUrl = URL.createObjectURL(blob);
            return { photoId: photo.id, blobUrl };
          })
        );

        if (signal.aborted) return;

        // Update cache with successful results
        const updates: Record<number, string> = {};
        for (const result of results) {
          if (result.status === 'fulfilled' && result.value) {
            blobUrlsRef.current.push(result.value.blobUrl);
            updates[result.value.photoId] = result.value.blobUrl;
          }
        }

        if (Object.keys(updates).length > 0) {
          setThumbnailCache((prev) => ({ ...prev, ...updates }));
        }
      }
    };

    loadThumbnails();

    return () => {
      abortControllerRef.current?.abort();
    };
    // Note: thumbnailCache intentionally excluded to prevent infinite loop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geotaggedPhotos]);

  // Cleanup blob URLs on unmount
  useEffect(() => {
    return () => {
      blobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      blobUrlsRef.current = [];
    };
  }, []);

  // Helper to get photo URL
  const getPhotoUrl = useCallback(
    (photo: Photo): string | null => {
      if (photo.source === 'local' && photo.thumbnailPath) {
        return getFullAssetUrl(photo.thumbnailPath);
      }
      if (photo.source === 'immich') {
        return thumbnailCache[photo.id] || null;
      }
      // Fallback for photos without explicit source
      if (photo.thumbnailPath) {
        // Check if it's an Immich URL that requires authentication
        if (photo.thumbnailPath.includes('/api/immich/')) {
          return thumbnailCache[photo.id] || null;
        }
        return getFullAssetUrl(photo.thumbnailPath);
      }
      return null;
    },
    [thumbnailCache]
  );

  // Create custom marker icon with photo thumbnail and source-colored ring
  // Using data attributes for styling instead of inline style string to avoid XSS
  const createPhotoMarker = useCallback(
    (photo: PhotoWithResolvedLocation): DivIcon => {
      const photoUrl = getPhotoUrl(photo);
      const source = photo.resolvedLocation?.source || 'exif';
      const ringColor = SOURCE_RING_COLORS[source];
      const isDashed = source === 'album_location';

      // Build styles safely - ringColor is from a hardcoded object, not user input
      const boxShadowStyle = `0 0 0 3px ${ringColor}`;
      const borderStyle = isDashed ? 'dashed' : 'solid';

      // Use safe URL encoding for the background image
      let backgroundStyle = 'background-color: #9CA3AF;';
      if (photoUrl) {
        const safeUrl = safeUrlForCss(photoUrl);
        backgroundStyle = `background-image: url('${safeUrl}'); background-size: cover; background-position: center;`;
      }

      return new DivIcon({
        className: 'photo-marker-icon',
        html: `<div class="w-12 h-12 rounded-full border-2 border-white shadow-lg overflow-hidden" style="box-shadow: ${boxShadowStyle}; border-style: ${borderStyle}; ${backgroundStyle}"></div>`,
        iconSize: [48, 48],
        iconAnchor: [24, 24],
      });
    },
    [getPhotoUrl]
  );

  // Loading state
  if (isLoading) {
    return (
      <div className={`flex flex-col items-center justify-center ${fill ? 'h-full' : 'h-96'} rounded-2xl border border-gray-200 bg-cream dark:border-dusk-700 dark:bg-navy-900`}>
        <LoadingSpinner size="lg" label="Loading photo places…" />
      </div>
    );
  }

  // Empty state
  if (geotaggedPhotos.length === 0) {
    return (
      <div className={`flex flex-col items-center justify-center ${fill ? 'h-full' : 'h-96'} rounded-2xl border border-gray-200 bg-cream dark:border-dusk-700 dark:bg-navy-900`}>
        <Icon name="map" size={48} className="mb-3 text-primary-700 dark:text-gold" />
        <p className="font-display text-lg font-semibold text-charcoal dark:text-white">No photos with locations</p>
        <p className="mt-1 max-w-md px-4 text-center text-sm text-slate dark:text-dusk-300">
          Photos show up on the map when they have GPS data, are linked to a place, or belong to an album linked to a
          place.
        </p>
      </div>
    );
  }

  // Calculate initial center from resolved locations (safe due to filter above)
  const centerLat =
    geotaggedPhotos.reduce((sum, p) => sum + (p.resolvedLocation?.latitude ?? 0), 0) / geotaggedPhotos.length;
  const centerLng =
    geotaggedPhotos.reduce((sum, p) => sum + (p.resolvedLocation?.longitude ?? 0), 0) / geotaggedPhotos.length;

  return (
    <div className={fill ? 'flex flex-col h-full' : 'space-y-2'}>
      {showLegend && <LocationSourceLegend stats={stats} />}

      <div
        className={`${
          fill ? 'flex-1 min-h-0' : 'h-64 sm:h-80 md:h-96 lg:h-[500px]'
        } isolate rounded-2xl overflow-hidden border border-gray-200 dark:border-dusk-700`}
      >
        {/* isolate: Leaflet's panes use z-index 400+; keep them inside this box so overlays (the photo lightbox) sit above the map */}
        <MapContainer center={[centerLat, centerLng]} zoom={10} className="h-full w-full" scrollWheelZoom={true}>
          <AppTileLayer />
          <MapUnmountGuard />
          <MapBoundsHandler photos={geotaggedPhotos} />

          <MarkerClusterGroup chunkedLoading>
            {geotaggedPhotos.map((photo) => {
              const photoUrl = getPhotoUrl(photo);
              return (
                <Marker
                  key={photo.id}
                  position={[photo.resolvedLocation!.latitude, photo.resolvedLocation!.longitude]}
                  icon={createPhotoMarker(photo)}
                  eventHandlers={{
                    click: () => onPhotoClick?.(photo),
                  }}
                >
                  <Popup>
                    <div className="w-48">
                      {photoUrl ? (
                        <img
                          src={photoUrl}
                          alt={photo.caption || 'Photo'}
                          className="w-full h-32 object-cover rounded-t-lg"
                          width={200}
                          height={150}
                        />
                      ) : (
                        <div className="w-full h-32 bg-gray-200 flex items-center justify-center rounded-t-lg">
                          <Icon name="photo" size={32} className="text-gray-400" />
                        </div>
                      )}
                      <div className="p-2">
                        {photo.caption && (
                          <p className="text-sm font-medium text-gray-900 dark:text-dusk-100 line-clamp-2">
                            {photo.caption}
                          </p>
                        )}
                        {photo.takenAt && (
                          <p className="text-xs text-gray-500 mt-1">{new Date(photo.takenAt).toLocaleDateString()}</p>
                        )}
                        {photo.resolvedLocation && (
                          <div className="mt-1">
                            <LocationSourceIndicator
                              source={photo.resolvedLocation.source}
                              locationName={photo.resolvedLocation.locationName}
                            />
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => onPhotoClick?.(photo)}
                          className="mt-2 text-xs font-semibold text-primary-700 hover:underline"
                        >
                          View full size
                        </button>
                      </div>
                    </div>
                  </Popup>
                </Marker>
              );
            })}
          </MarkerClusterGroup>
        </MapContainer>
      </div>
    </div>
  );
}
