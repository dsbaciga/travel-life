import { useEffect } from 'react';
import { useImmichThumbnailCache } from '../../hooks/useImmichThumbnail';
import { getFullAssetUrl } from '../../lib/config';
import type { StoryPhoto } from '../../utils/tripStory';

export type StoryPhotoSize = 'small' | 'large';

/**
 * Turns story photos into image URLs. Local photos (and every public-page photo) are plain URLs.
 * Immich thumbnails need the sign-in token, so they load through the shared authenticated cache
 * and show once ready.
 */
export function useStoryPhotoSrc(photos: StoryPhoto[]) {
  const { getThumbnailUrl, loadThumbnails } = useImmichThumbnailCache();
  const immich = photos.filter((p) => p.source === 'immich');
  const signature = immich.map((p) => p.id).join(',');

  useEffect(() => {
    if (immich.length === 0) return;
    void loadThumbnails(immich.map((p) => ({ id: p.id, thumbnailPath: p.thumbnailPath, source: p.source })));
    // loadThumbnails is recreated each render and skips photos it already has.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return (photo: StoryPhoto, size: StoryPhotoSize = 'small'): string | null => {
    if (photo.source === 'immich') return getThumbnailUrl(photo.id);
    const path = size === 'large' ? photo.fullPath || photo.thumbnailPath : photo.thumbnailPath || photo.fullPath;
    return getFullAssetUrl(path);
  };
}
