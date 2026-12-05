import { useEffect, useRef, useState } from 'react';
import type { Trip } from '../types/trip';
import { resolveTripCoverUrl } from '../lib/tripCover';

/**
 * The URL to show for a trip's cover photo, or null when the trip has none (or it is still loading).
 *
 * Immich and local covers can need a blob URL; this hook owns it, revoking the old one when the cover
 * changes and when the component unmounts, so both trip headers share one copy of that bookkeeping.
 *
 * @param trip - Only the three cover fields are read
 * @returns The full-size cover URL, or null
 */
export function useTripCoverPhotoUrl(
  trip: Pick<Trip, 'coverPhoto' | 'coverImagePath' | 'coverImageThumbnailPath'>
): string | null {
  const [coverPhotoUrl, setCoverPhotoUrl] = useState<string | null>(null);
  const coverBlobUrlRef = useRef<string | null>(null);

  const { coverPhoto, coverImagePath, coverImageThumbnailPath } = trip;

  useEffect(() => {
    let cancelled = false;

    const loadCoverPhoto = async () => {
      const { url, blobUrl } = await resolveTripCoverUrl(
        { coverPhoto, coverImagePath, coverImageThumbnailPath },
        { preferThumbnail: false }
      );

      // A newer run has taken over; don't leak the blob it will never display
      if (cancelled) {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        return;
      }

      // Revoke the previous blob URL before swapping in the new source
      if (coverBlobUrlRef.current) {
        URL.revokeObjectURL(coverBlobUrlRef.current);
        coverBlobUrlRef.current = null;
      }

      coverBlobUrlRef.current = blobUrl;
      setCoverPhotoUrl(url);
    };

    loadCoverPhoto();

    // Cleanup blob URL when the component unmounts or the cover changes
    return () => {
      cancelled = true;
      if (coverBlobUrlRef.current) {
        URL.revokeObjectURL(coverBlobUrlRef.current);
        coverBlobUrlRef.current = null;
      }
    };
  }, [coverPhoto, coverImagePath, coverImageThumbnailPath]);

  return coverPhotoUrl;
}

export default useTripCoverPhotoUrl;
