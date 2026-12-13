import { useState, useEffect, useRef } from 'react';
import { getFullAssetUrl } from '../lib/config';
import { getAccessToken } from '../lib/axios';

/**
 * Hook to get an authenticated thumbnail URL for a photo.
 * For Immich photos, fetches with auth and returns a blob URL.
 * For local photos, returns the direct URL.
 *
 * @param thumbnailPath - The thumbnail path from the photo object
 * @param source - The photo source ('local' or 'immich')
 * @returns The URL to use in an img src, or null if not available
 */
export function useImmichThumbnail(
  thumbnailPath: string | null | undefined,
  source: string | null | undefined
): string | null {
  // The URL is stored with the request it belongs to, so a render for a new path never shows
  // the previous path's photo while the new one loads.
  const requestKey = `${source ?? ''}|${thumbnailPath ?? ''}`;
  const [result, setResult] = useState<{ key: string; url: string | null }>({
    key: requestKey,
    url: null,
  });

  useEffect(() => {
    if (!thumbnailPath) {
      setResult({ key: requestKey, url: null });
      return;
    }

    // For local photos, return direct URL
    if (source === 'local' || !thumbnailPath.includes('/api/immich/')) {
      setResult({ key: requestKey, url: getFullAssetUrl(thumbnailPath) });
      return;
    }

    // For Immich photos, fetch with authentication. A newer path (or unmount) aborts this
    // request, and its blob is never created, so a slow earlier photo cannot replace the
    // current one or leak its blob URL.
    const controller = new AbortController();
    let createdUrl: string | null = null;

    const fetchThumbnail = async () => {
      const token = getAccessToken();
      const fullUrl = token ? getFullAssetUrl(thumbnailPath) : null;
      if (!token || !fullUrl) {
        setResult({ key: requestKey, url: null });
        return;
      }

      try {
        const response = await fetch(fullUrl, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        if (!response.ok) {
          setResult({ key: requestKey, url: null });
          return;
        }
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        createdUrl = URL.createObjectURL(blob);
        setResult({ key: requestKey, url: createdUrl });
      } catch {
        if (!controller.signal.aborted) setResult({ key: requestKey, url: null });
      }
    };

    fetchThumbnail();

    return () => {
      controller.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
        createdUrl = null;
      }
    };
  }, [thumbnailPath, source, requestKey]);

  return result.key === requestKey ? result.url : null;
}

/**
 * Hook to manage a cache of authenticated thumbnail URLs for multiple photos.
 * Use this when rendering a list of photos.
 *
 * @returns Object with cache state and loading function
 */
export function useImmichThumbnailCache() {
  const [cache, setCache] = useState<Record<number, string>>({});
  const blobUrlsRef = useRef<string[]>([]);
  const loadingRef = useRef<Set<number>>(new Set());

  const loadThumbnail = async (
    photoId: number,
    thumbnailPath: string | null | undefined,
    source: string | null | undefined
  ): Promise<void> => {
    // Skip if already cached or loading
    if (cache[photoId] || loadingRef.current.has(photoId)) {
      return;
    }

    if (!thumbnailPath) {
      return;
    }

    // For local photos, use direct URL
    if (source === 'local' || !thumbnailPath.includes('/api/immich/')) {
      const url = getFullAssetUrl(thumbnailPath);
      if (url) {
        setCache((prev) => ({ ...prev, [photoId]: url }));
      }
      return;
    }

    // Mark as loading
    loadingRef.current.add(photoId);

    // For Immich photos, fetch with authentication
    const token = getAccessToken();
    if (!token) {
      loadingRef.current.delete(photoId);
      return;
    }

    try {
      const fullUrl = getFullAssetUrl(thumbnailPath);
      if (!fullUrl) {
        loadingRef.current.delete(photoId);
        return;
      }

      const response = await fetch(fullUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.ok) {
        const blob = await response.blob();
        const blobUrl = URL.createObjectURL(blob);
        blobUrlsRef.current.push(blobUrl);
        setCache((prev) => ({ ...prev, [photoId]: blobUrl }));
      }
    } catch {
      // Skip failed thumbnails
    } finally {
      loadingRef.current.delete(photoId);
    }
  };

  const loadThumbnails = async (
    photos: Array<{
      id: number;
      thumbnailPath?: string | null;
      source?: string | null;
    }>
  ): Promise<void> => {
    await Promise.all(
      photos.map((photo) =>
        loadThumbnail(photo.id, photo.thumbnailPath, photo.source)
      )
    );
  };

  const getThumbnailUrl = (photoId: number): string | null => {
    return cache[photoId] || null;
  };

  const cleanup = () => {
    blobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    blobUrlsRef.current = [];
  };

  // Cleanup on unmount
  useEffect(() => {
    return cleanup;
  }, []);

  return {
    cache,
    loadThumbnail,
    loadThumbnails,
    getThumbnailUrl,
    cleanup,
  };
}

/**
 * Get the appropriate thumbnail URL for a photo.
 * For local photos, returns the direct URL.
 * For Immich photos, returns null (caller should use cached blob URL).
 *
 * @param thumbnailPath - The thumbnail path from the photo object
 * @param source - The photo source ('local' or 'immich')
 * @returns The URL for local photos, or null for Immich photos
 */
export function getLocalThumbnailUrl(
  thumbnailPath: string | null | undefined,
  source: string | null | undefined
): string | null {
  if (!thumbnailPath) {
    return null;
  }

  // For local photos, return direct URL
  if (source === 'local' || !thumbnailPath.includes('/api/immich/')) {
    return getFullAssetUrl(thumbnailPath);
  }

  // For Immich photos, return null (need to use authenticated cache)
  return null;
}

/**
 * Check if a photo is an Immich photo that requires authentication
 */
export function isImmichPhoto(
  thumbnailPath: string | null | undefined,
  source: string | null | undefined
): boolean {
  if (!thumbnailPath) {
    return false;
  }
  return source === 'immich' || thumbnailPath.includes('/api/immich/');
}
