import { useEffect } from "react";
import type { Photo } from "../../types/photo";
import { getFullAssetUrl } from "../../lib/config";
import { useImmichThumbnailCache, isImmichPhoto } from "../../hooks/useImmichThumbnail";
import PhotoLightbox from "../PhotoLightbox";

interface PhotoMapLightboxProps {
  tripId: number;
  /** The photo clicked on the map, or null when the viewer is closed. */
  photo: Photo | null;
  onPhotoChange: (photo: Photo | null) => void;
}

/**
 * Opens a photo clicked on the photo map in the full-screen viewer.
 * The map only reports the clicked photo, so the viewer shows just that one.
 */
export default function PhotoMapLightbox({ tripId, photo, onPhotoChange }: PhotoMapLightboxProps) {
  const { loadThumbnails, getThumbnailUrl } = useImmichThumbnailCache();

  // Immich photos need an authenticated fetch before they can be shown
  useEffect(() => {
    if (photo && isImmichPhoto(photo.thumbnailPath, photo.source)) {
      loadThumbnails([photo]);
    }
    // loadThumbnails is recreated each render; the photo is what matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo]);

  if (!photo) return null;

  const getPhotoUrl = (p: Photo): string | null => {
    if (p.source === "local") return getFullAssetUrl(p.localPath) || null;
    if (isImmichPhoto(p.thumbnailPath, p.source)) return getThumbnailUrl(p.id) || null;
    return getFullAssetUrl(p.thumbnailPath) || null;
  };

  return (
    <PhotoLightbox
      photo={photo}
      photos={[photo]}
      getPhotoUrl={getPhotoUrl}
      onClose={() => onPhotoChange(null)}
      onNavigate={onPhotoChange}
      tripId={tripId}
    />
  );
}
