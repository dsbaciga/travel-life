import { useEffect, useRef, useState } from 'react';
import { TileLayer } from 'react-leaflet';
import { useMapTiles } from '../hooks/useMapTiles';

/** Consecutive tile errors (no tile loading in between) before Google tiles are abandoned. */
export const TILE_ERROR_THRESHOLD = 4;

interface AppTileLayerProps {
  /** Force OpenStreetMap/CARTO tiles (e.g. on public shared trips). */
  forceOpenStreetMap?: boolean;
}

/**
 * The app's base map layer. Drop it inside a `MapContainer` instead of a
 * hand-written `TileLayer`, so every map shares one style and English
 * labels (see `getMapTileConfig`). Falls back to OpenStreetMap when Google
 * Map Tiles keep failing (quota, invalid key): only after several errors in
 * a row with no tile loading in between. The fallback is tied to the Google
 * tile URL that failed, so it resets when the provider, map type or theme
 * changes, and a bad key cannot make the layer flip back and forth.
 * Going offline uses OpenStreetMap; coming back online allows Google again.
 */
export default function AppTileLayer({ forceOpenStreetMap = false }: AppTileLayerProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [, setOnlineTick] = useState(0);
  const errorCountRef = useRef(0);

  // useMapTiles reads navigator.onLine during render, so re-render on changes.
  useEffect(() => {
    const bump = () => setOnlineTick((n) => n + 1);
    window.addEventListener('online', bump);
    window.addEventListener('offline', bump);
    return () => {
      window.removeEventListener('online', bump);
      window.removeEventListener('offline', bump);
    };
  }, []);

  const preferred = useMapTiles({ forceOpenStreetMap });
  const osm = useMapTiles({ forceOpenStreetMap: true });
  const isGoogleTiles = preferred.url.includes('/google-maps/tiles/');
  const useFallback = isGoogleTiles && failedUrl === preferred.url;
  const tiles = useFallback ? osm : preferred;
  const watchErrors = isGoogleTiles && !useFallback;

  useEffect(() => {
    errorCountRef.current = 0;
  }, [preferred.url]);

  // Keyed by URL: Leaflet does not swap tiles when only the `url` prop changes.
  return (
    <TileLayer
      key={tiles.url}
      url={tiles.url}
      attribution={tiles.attribution}
      maxZoom={tiles.maxZoom}
      eventHandlers={
        watchErrors
          ? {
              tileload: () => {
                errorCountRef.current = 0;
              },
              tileerror: () => {
                errorCountRef.current += 1;
                if (errorCountRef.current >= TILE_ERROR_THRESHOLD) {
                  setFailedUrl(preferred.url);
                }
              },
            }
          : undefined
      }
    />
  );
}
