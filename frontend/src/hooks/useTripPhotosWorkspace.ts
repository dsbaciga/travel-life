import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import photoService, { type PhotoSortField, type PhotoSortOrder } from '../services/photo.service';
import type { Photo } from '../types/photo';
import { usePagedPagination } from './usePagedPagination';

interface UseTripPhotosWorkspaceOptions {
  /** The trip's id; undefined while the trip is still loading. */
  tripId: number | undefined;
  /** Load photos (and reload when the album or trip changes). Off clears them. */
  enabled: boolean;
  /** Also load the Immich asset ids already in the trip, so the Immich browser can hide them. */
  loadImmichAssetIds: boolean;
}

/**
 * All the state behind the trip's Photos view: the selected album, the three paged photo lists
 * (the whole trip, "No album yet" and one album), the sort, the Immich asset ids already in the
 * trip, and the `?photo=<id>` lightbox and `?album=<id>` album deep links.
 *
 * The Chronicle's Photos view is the one place that uses it, so photos load and sort the same way
 * wherever they are shown.
 *
 * @param options.enabled - false until a surface that shows photos is on screen
 * @param options.loadImmichAssetIds - true only where the Immich browser can open
 * @returns Props for `TripPhotosTab`, minus the albums, counts and confirm dialog the caller owns
 */
export function useTripPhotosWorkspace({ tripId, enabled, loadImmichAssetIds }: UseTripPhotosWorkspaceOptions) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedAlbumId, setSelectedAlbumId] = useState<number | null>(null);
  const [filteredPhotos, setFilteredPhotos] = useState<Photo[]>([]);

  // Photo sorting state
  const sortByRef = useRef<PhotoSortField>('date');
  const sortOrderRef = useRef<PhotoSortOrder>('desc');

  // `?photo=<id>` deep link (global search): opens that photo in the lightbox.
  const photoParam = searchParams.get('photo');
  const openPhotoId = photoParam != null && /^\d+$/.test(photoParam) ? Number(photoParam) : null;
  const handleOpenPhotoHandled = useCallback(() => {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('photo');
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  // `?album=<id>` deep link: opens that album once, then leaves the URL alone so picking another
  // album by hand is not undone.
  const albumParam = searchParams.get('album');
  useEffect(() => {
    // Only the instance that shows the photos consumes the link.
    if (!enabled || albumParam == null) return;
    if (/^\d+$/.test(albumParam) && Number(albumParam) > 0) setSelectedAlbumId(Number(albumParam));
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('album');
        return next;
      },
      { replace: true }
    );
  }, [enabled, albumParam, setSearchParams]);

  // Paged pagination keeps one page in memory at a time.
  const photosPagination = usePagedPagination<Photo>(
    async (skip, take) => {
      if (!tripId) return { items: [], total: 0, hasMore: false };
      const result = await photoService.getPhotosByTrip(tripId, {
        skip,
        take,
        sortBy: sortByRef.current,
        sortOrder: sortOrderRef.current,
      });
      return { items: result.photos, total: result.total || 0, hasMore: result.hasMore };
    },
    { pageSize: 40 }
  );

  const unsortedPagination = usePagedPagination<Photo>(
    async (skip, take) => {
      if (!tripId) return { items: [], total: 0, hasMore: false };
      const result = await photoService.getUnsortedPhotosByTrip(tripId, {
        skip,
        take,
        sortBy: sortByRef.current,
        sortOrder: sortOrderRef.current,
      });
      return { items: result.photos, total: result.total || 0, hasMore: result.hasMore };
    },
    { pageSize: 40 }
  );

  const albumPhotosPagination = usePagedPagination<Photo>(
    async (skip, take) => {
      if (!selectedAlbumId || selectedAlbumId <= 0) return { items: [], total: 0, hasMore: false };
      const result = await photoService.getAlbumById(selectedAlbumId, {
        skip,
        take,
        sortBy: sortByRef.current,
        sortOrder: sortOrderRef.current,
      });
      return {
        items: result.photos.map((p) => p.photo),
        total: result.total || 0,
        hasMore: result.hasMore || false,
      };
    },
    { pageSize: 40 }
  );

  // Existing Immich asset ids, to exclude from the Immich browser
  const [existingImmichAssetIds, setExistingImmichAssetIds] = useState<Set<string>>(new Set());

  // Google Photos ids already imported into the trip, for the "Already in trip" badge
  const [existingGooglePhotosIds, setExistingGooglePhotosIds] = useState<Set<string>>(new Set());

  // Refreshes both the Immich and the Google Photos id sets after an import
  const refreshImmichAssetIds = useCallback(async () => {
    if (!tripId) return;
    try {
      const assetIds = await photoService.getImmichAssetIdsByTrip(tripId);
      setExistingImmichAssetIds(new Set(assetIds));
    } catch (error) {
      console.error('Failed to load Immich asset IDs:', error);
    }
    try {
      const ids = await photoService.getGooglePhotosIdsByTrip(tripId);
      setExistingGooglePhotosIds(new Set(ids));
    } catch (error) {
      console.error('Failed to load Google Photos IDs:', error);
    }
  }, [tripId]);

  // Handle photo sort change
  const handlePhotoSortChange = (sortBy: PhotoSortField, sortOrder: PhotoSortOrder) => {
    sortByRef.current = sortBy;
    sortOrderRef.current = sortOrder;

    if (selectedAlbumId === null) {
      photosPagination.clear();
      photosPagination.loadInitial();
    } else if (selectedAlbumId === -1) {
      unsortedPagination.clear();
      unsortedPagination.loadInitial();
    } else if (selectedAlbumId > 0) {
      albumPhotosPagination.clear();
      albumPhotosPagination.loadInitial();
    }
  };

  // Only load the Immich asset ids where the Photos view is open
  useEffect(() => {
    let cancelled = false;
    if (tripId && !isNaN(tripId) && loadImmichAssetIds) {
      photoService
        .getImmichAssetIdsByTrip(tripId)
        .then((assetIds) => {
          if (!cancelled) setExistingImmichAssetIds(new Set(assetIds));
        })
        .catch((error) => {
          if (!cancelled) console.error('Failed to load Immich asset IDs:', error);
        });
      photoService
        .getGooglePhotosIdsByTrip(tripId)
        .then((ids) => {
          if (!cancelled) setExistingGooglePhotosIds(new Set(ids));
        })
        .catch((error) => {
          if (!cancelled) console.error('Failed to load Google Photos IDs:', error);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [tripId, loadImmichAssetIds]);

  useEffect(() => {
    if (!tripId || !enabled) return;

    // Clear filtered photos immediately to prevent a thumbnail loading race condition
    setFilteredPhotos([]);

    // Clear the lists that are not showing when switching views
    if (selectedAlbumId === null) {
      unsortedPagination.clear();
      albumPhotosPagination.clear();
      photosPagination.loadInitial();
    } else if (selectedAlbumId === -1) {
      photosPagination.clear();
      albumPhotosPagination.clear();
      unsortedPagination.loadInitial();
    } else if (selectedAlbumId > 0) {
      photosPagination.clear();
      unsortedPagination.clear();
      albumPhotosPagination.loadInitial();
    }
    // The three pagination objects are intentionally omitted because their
    // loadFunction is an inline arrow, so loadInitial gets a new identity every
    // render and listing it would refetch in a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, selectedAlbumId, tripId]);

  // Update filtered photos based on selected album
  useEffect(() => {
    if (selectedAlbumId === null) {
      setFilteredPhotos(photosPagination.items);
    } else if (selectedAlbumId === -1) {
      setFilteredPhotos(unsortedPagination.items);
    } else {
      setFilteredPhotos(albumPhotosPagination.items);
    }
  }, [selectedAlbumId, photosPagination.items, unsortedPagination.items, albumPhotosPagination.items]);

  return {
    selectedAlbumId,
    setSelectedAlbumId,
    filteredPhotos,
    photosPagination,
    unsortedPagination,
    albumPhotosPagination,
    handlePhotoSortChange,
    sortBy: sortByRef.current,
    sortOrder: sortOrderRef.current,
    existingImmichAssetIds,
    existingGooglePhotosIds,
    refreshImmichAssetIds,
    openPhotoId,
    handleOpenPhotoHandled,
  };
}
