/**
 * PrintMiniMap - Static maps for the printable itinerary (Chronicle).
 *
 * The map is drawn here from ordinary map tiles (the CARTO light basemap the rest of the app uses)
 * with the pins laid over them, so printing depends on no third-party "static map" service. Tiles
 * are plain `<img>` elements, which print reliably; the print host waits for them to load.
 */
import { CARTO_TILE_URLS } from '../../lib/tileUtils';

export interface PrintMapPoint {
  latitude: number;
  longitude: number;
}

interface PrintMapPin extends PrintMapPoint {
  color: string;
}

const MAP_WIDTH = 300;
const MAP_HEIGHT = 150;
const TILE_SIZE = 256;
/** Double-density tiles, drawn at 256px, so the map stays sharp on paper. */
const TILE_URL = CARTO_TILE_URLS.light.replace('.png', '@2x.png');
const PIN_RED = '#dc2626';
const PIN_GREEN = '#16a34a';

/** Web Mercator: a coordinate's position in pixels on the whole-world map at a zoom level. */
function worldPixel(point: PrintMapPoint, zoom: number): { x: number; y: number } {
  const size = TILE_SIZE * Math.pow(2, zoom);
  const latRad = (Math.max(-85.0511, Math.min(85.0511, point.latitude)) * Math.PI) / 180;
  return {
    x: ((point.longitude + 180) / 360) * size,
    y: ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * size,
  };
}

interface StaticTileMapProps {
  center: PrintMapPoint;
  zoom: number;
  pins: PrintMapPin[];
  label: string;
  loading: 'lazy' | 'eager';
}

/** A fixed-size map: the tiles that cover the box around `center`, with a pin per point. */
function StaticTileMap({ center, zoom, pins, label, loading }: StaticTileMapProps) {
  const centerPx = worldPixel(center, zoom);
  const left = centerPx.x - MAP_WIDTH / 2;
  const top = centerPx.y - MAP_HEIGHT / 2;
  const tilesPerSide = Math.pow(2, zoom);

  const tiles: Array<{ key: string; src: string; x: number; y: number }> = [];
  for (let tx = Math.floor(left / TILE_SIZE); tx <= Math.floor((left + MAP_WIDTH) / TILE_SIZE); tx++) {
    for (let ty = Math.floor(top / TILE_SIZE); ty <= Math.floor((top + MAP_HEIGHT) / TILE_SIZE); ty++) {
      if (ty < 0 || ty >= tilesPerSide) continue;
      // The map repeats sideways, so a column past either edge wraps round.
      const wrappedX = ((tx % tilesPerSide) + tilesPerSide) % tilesPerSide;
      tiles.push({
        key: `${tx}/${ty}`,
        src: TILE_URL.replace('{z}', String(zoom)).replace('{x}', String(wrappedX)).replace('{y}', String(ty)),
        x: tx * TILE_SIZE - left,
        y: ty * TILE_SIZE - top,
      });
    }
  }

  return (
    <div
      role="img"
      aria-label={label}
      className="print-mini-map-image"
      style={{
        position: 'relative',
        overflow: 'hidden',
        flex: 'none',
        width: `${MAP_WIDTH}px`,
        height: `${MAP_HEIGHT}px`,
        borderRadius: '4px',
        border: '1px solid #e5e7eb',
        background: '#f3f4f6',
      }}
    >
      {tiles.map((tile) => (
        <img
          key={tile.key}
          src={tile.src}
          alt=""
          className="print-mini-map-tile"
          loading={loading}
          style={{
            position: 'absolute',
            left: `${tile.x}px`,
            top: `${tile.y}px`,
            width: `${TILE_SIZE}px`,
            height: `${TILE_SIZE}px`,
            maxWidth: 'none',
          }}
        />
      ))}
      {pins.map((pin, index) => {
        const px = worldPixel(pin, zoom);
        return (
          // An SVG shape prints as drawn; a CSS background colour is dropped by most print dialogs.
          <svg
            key={index}
            data-testid="print-map-pin"
            width="14"
            height="20"
            viewBox="0 0 14 20"
            aria-hidden="true"
            style={{ position: 'absolute', left: `${px.x - left - 7}px`, top: `${px.y - top - 20}px` }}
          >
            <path
              d="M7 0C3.1 0 0 3.1 0 7c0 5 7 13 7 13s7-8 7-13c0-3.9-3.1-7-7-7z"
              fill={pin.color}
              stroke="#ffffff"
              strokeWidth="1"
            />
            <circle cx="7" cy="7" r="2.5" fill="#ffffff" />
          </svg>
        );
      })}
      <span
        style={{
          position: 'absolute',
          right: 0,
          bottom: 0,
          padding: '0 3px',
          fontSize: '7px',
          lineHeight: '10px',
          color: '#374151',
          background: 'rgba(255,255,255,0.8)',
        }}
      >
        © OpenStreetMap contributors © CARTO
      </span>
    </div>
  );
}

interface PrintMiniMapProps {
  latitude: number;
  longitude: number;
  label?: string;
  zoom?: number;
  /**
   * More pins on the same map (a day's stops). The map centres on all of them, with `latitude` and
   * `longitude` as the first pin; `zoom` is ignored in favour of one that fits them.
   */
  extraPoints?: PrintMapPoint[];
  /**
   * `eager` makes the browser fetch the tiles even though the print wrapper is hidden on screen, so
   * the Chronicle can wait for them before opening the print dialog.
   */
  loading?: 'lazy' | 'eager';
}

/** The closest zoom at which every pin, drawn whole, fits inside the map with a margin to spare. */
function zoomToFit(points: PrintMapPoint[]): number {
  for (let zoom = 15; zoom > 1; zoom--) {
    const pixels = points.map((p) => worldPixel(p, zoom));
    const xs = pixels.map((p) => p.x);
    const ys = pixels.map((p) => p.y);
    const fitsAcross = Math.max(...xs) - Math.min(...xs) <= MAP_WIDTH - 40;
    // More room top to bottom: a pin stands 20px above its point.
    const fitsDown = Math.max(...ys) - Math.min(...ys) <= MAP_HEIGHT - 60;
    if (fitsAcross && fitsDown) return zoom;
  }
  return 1;
}

/** The middle of a set of points, by their bounding box. */
function centerOf(points: PrintMapPoint[]): PrintMapPoint {
  const lats = points.map((p) => p.latitude);
  const lngs = points.map((p) => p.longitude);
  return {
    latitude: (Math.max(...lats) + Math.min(...lats)) / 2,
    longitude: (Math.max(...lngs) + Math.min(...lngs)) / 2,
  };
}

/** A map with one pin, or one pin per stop of a day. */
export default function PrintMiniMap({
  latitude,
  longitude,
  label,
  zoom = 15,
  extraPoints = [],
  loading = 'lazy',
}: PrintMiniMapProps) {
  const points: PrintMapPoint[] = [{ latitude, longitude }, ...extraPoints];

  // Google Maps link for the location (useful if printed and user wants to navigate)
  const googleMapsUrl = `https://www.google.com/maps?q=${latitude},${longitude}`;

  return (
    <div className="print-mini-map">
      <StaticTileMap
        center={centerOf(points)}
        zoom={points.length > 1 ? zoomToFit(points) : zoom}
        pins={points.map((p) => ({ ...p, color: PIN_RED }))}
        label={label ? `Map of ${label}` : 'Place map'}
        loading={loading}
      />
      <div className="print-mini-map-coords" style={{ fontSize: '9px', color: '#6b7280', marginTop: '2px' }}>
        {latitude.toFixed(5)}, {longitude.toFixed(5)}
        <span style={{ marginLeft: '8px', color: '#3b82f6' }}>
          <a href={googleMapsUrl} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none', color: 'inherit' }}>
            Open in Maps
          </a>
        </span>
      </div>
    </div>
  );
}

/**
 * PrintRouteMap - Static map showing the two ends of a route (for transportation)
 */
interface PrintRouteMapProps {
  fromLatitude: number;
  fromLongitude: number;
  toLatitude: number;
  toLongitude: number;
  fromLabel?: string;
  toLabel?: string;
}

export function PrintRouteMap({
  fromLatitude,
  fromLongitude,
  toLatitude,
  toLongitude,
  fromLabel,
  toLabel,
}: PrintRouteMapProps) {
  const from: PrintMapPoint = { latitude: fromLatitude, longitude: fromLongitude };
  const to: PrintMapPoint = { latitude: toLatitude, longitude: toLongitude };

  // Google Maps directions link
  const googleMapsUrl = `https://www.google.com/maps/dir/${fromLatitude},${fromLongitude}/${toLatitude},${toLongitude}`;

  return (
    <div className="print-mini-map print-route-map">
      <StaticTileMap
        center={centerOf([from, to])}
        zoom={zoomToFit([from, to])}
        pins={[
          { ...from, color: PIN_GREEN },
          { ...to, color: PIN_RED },
        ]}
        label={`Route from ${fromLabel || 'start'} to ${toLabel || 'end'}`}
        loading="lazy"
      />
      <div className="print-mini-map-legend" style={{ fontSize: '9px', color: '#6b7280', marginTop: '2px', display: 'flex', gap: '12px' }}>
        <span><span style={{ color: PIN_GREEN }}>●</span> From</span>
        <span><span style={{ color: PIN_RED }}>●</span> To</span>
        <span style={{ marginLeft: 'auto', color: '#3b82f6' }}>
          <a href={googleMapsUrl} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none', color: 'inherit' }}>
            Get directions
          </a>
        </span>
      </div>
    </div>
  );
}
