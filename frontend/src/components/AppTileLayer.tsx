import { useEffect, useRef, useState } from 'react';
import { TileLayer } from 'react-leaflet';
import { useMapTiles } from '../hooks/useMapTiles';

interface AppTileLayerProps {
  /** Force OpenStreetMap/CARTO tiles (e.g. on public shared trips). */
  forceOpenStreetMap?: boolean;
}

/**
 * The app's base map layer. Drop it inside a `MapContainer` instead of a
 * hand-written `TileLayer`, so every map shares one style and English
 * labels (see `getMapTileConfig`). Automatically falls back to OpenStreetMap
 * if Google Map Tiles fail to load (quota, invalid key, or offline).
 */
export default function AppTileLayer({ forceOpenStreetMap = false }: AppTileLayerProps) {
  const [fallbackToOsm, setFallbackToOsm] = useState(false);
  const errorCountRef = useRef(0);
  const tiles = useMapTiles({ forceOpenStreetMap: forceOpenStreetMap || fallbackToOsm });
  const isGoogleTiles = tiles.url.includes('/google-maps/tiles/');

  // Reset fallback if the user switches back to OSM or changes tile URL
  useEffect(() => {
    errorCountRef.current = 0;
  }, [tiles.url]);

  // Keyed by URL: Leaflet does not swap tiles when only the `url` prop changes.
  return (
    <TileLayer
      key={tiles.url}
      url={tiles.url}
      attribution={tiles.attribution}
      maxZoom={tiles.maxZoom}
      eventHandlers={
        isGoogleTiles
          ? {
              tileerror: () => {
                errorCountRef.current += 1;
                if (errorCountRef.current >= 2) {
                  setFallbackToOsm(true);
                }
              },
            }
          : undefined
      }
    />
  );
}
