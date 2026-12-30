import { useState, useEffect } from "react";
import { getFullAssetUrl } from "../../lib/config";
import { getAccessToken } from "../../lib/axios";

/** History-state marker for the entry the lightbox pushes so Back closes it. */
export const HISTORY_MARKER = "tlLightbox";

/**
 * Fetch an Immich original with auth and expose it as a blob URL. `<video src>`
 * can't send the Bearer header the proxy requires, so it can't load it directly.
 */
export type ImmichVideoStatus = 'idle' | 'loading' | 'ready' | 'error';

interface ImmichVideoState {
  assetId: string | null;
  url: string | null;
  status: ImmichVideoStatus;
}

export function useImmichVideoUrl(assetId: string | null): { url: string | null; status: ImmichVideoStatus } {
  const [state, setState] = useState<ImmichVideoState>({ assetId: null, url: null, status: 'idle' });

  useEffect(() => {
    const token = getAccessToken();
    const fullUrl = assetId && getFullAssetUrl(`/api/immich/assets/${assetId}/original`);
    if (!assetId || !fullUrl || !token) {
      setState({ assetId, url: null, status: assetId ? 'error' : 'idle' });
      return;
    }

    setState({ assetId, url: null, status: 'loading' });
    const controller = new AbortController();
    let objectUrl: string | null = null;

    fetch(fullUrl, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error(`Video fetch failed: ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ assetId, url: objectUrl, status: 'ready' });
      })
      .catch(() => {
        // Aborted fetches are superseded by a newer request; only real failures are errors
        if (controller.signal.aborted) return;
        setState({ assetId, url: null, status: 'error' });
      });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [assetId]);

  // State from a previous asset must never leak into the current one: during the
  // render before the effect runs, report loading instead of a stale blob URL.
  if (assetId && state.assetId !== assetId) return { url: null, status: 'loading' };
  return { url: state.url, status: state.status };
}
