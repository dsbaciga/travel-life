import type { PhotoSortField, PhotoSortOrder } from '../../services/photo.service';
import { debugLogger } from '../../utils/debugLogger';

/** Number of photos beyond which we enable virtual scrolling for the grid */
export const VIRTUALIZATION_THRESHOLD = 50;
/** Fixed column count used for virtualization row calculation */
export const VIRTUAL_GRID_COLUMNS = 4;
/** Estimated row height in pixels (square aspect ratio items + gap) */
export const VIRTUAL_ROW_HEIGHT = 260;
/** Number of rows to render outside the visible area */
export const VIRTUAL_OVERSCAN = 3;

// Maximum number of retry attempts for failed thumbnails (to avoid infinite loops)
export const MAX_THUMBNAIL_RETRIES = 2;

function isPhotoSortField(value: string): value is PhotoSortField {
  return value === 'date' || value === 'caption' || value === 'created';
}

/**
 * Coerce a sort field to one the API accepts.
 *
 * Callers persist the previous selection (page state, saved filters), so the
 * retired `name` and `location` values can still arrive from an older session.
 * Mapping them here keeps a stale preference from wedging the gallery on a 400.
 */
export function normalizePhotoSortField(value: string | undefined): PhotoSortField {
  if (value && isPhotoSortField(value)) {
    return value;
  }
  // `name` was the old label for caption ordering; `location` no longer exists
  // server-side and used to fall through to date ordering anyway.
  return value === 'name' ? 'caption' : 'date';
}

/** Anything that is not an explicit "asc" sorts descending, the API default. */
export function normalizePhotoSortOrder(value: string | undefined): PhotoSortOrder {
  return value === 'asc' ? 'asc' : 'desc';
}

export const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Fetches a URL with exponential backoff retry logic for handling rate limiting.
 * Specifically designed to handle Immich API 429 responses gracefully.
 */
export async function fetchWithRetry(
  url: string,
  options: RequestInit,
  maxRetries = 4,
  initialDelay = 1000
): Promise<Response> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, options);

      // If rate limited, wait and retry
      if (response.status === 429 && attempt < maxRetries) {
        const retryDelay = initialDelay * Math.pow(2, attempt);
        debugLogger.log(
          `[PhotoGallery] Rate limited (429). Retrying in ${retryDelay}ms (attempt ${attempt + 1}/${maxRetries})`,
          { component: 'PhotoGallery' }
        );
        await delay(retryDelay);
        continue;
      }

      return response;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt < maxRetries) {
        const retryDelay = initialDelay * Math.pow(2, attempt);
        debugLogger.log(
          `[PhotoGallery] Fetch error. Retrying in ${retryDelay}ms (attempt ${attempt + 1}/${maxRetries})`,
          { component: 'PhotoGallery' }
        );
        await delay(retryDelay);
      }
    }
  }

  throw lastError || new Error('Fetch failed after retries');
}
