/**
 * PrintMiniMap - Static map for the printable itinerary (Chronicle), as wide as the page.
 *
 * The map is drawn here from ordinary map tiles (the CARTO light basemap the rest of the app uses)
 * with the pins laid over them, so printing depends on no third-party "static map" service. Tiles
 * are plain `<img>` elements, which print reliably; the print host waits for them to load.
 */
import { STILL_MAP_TILES } from '../../lib/tileUtils';

export interface PrintMapPoint {
  latitude: number;
  longitude: number;
}

/**
 * The map's own size, about the printable width of a Letter or A4 page in CSS pixels. Everything is
 * placed as a percentage of it, so the map stretches to whatever width the page really has.
 */
const MAP_WIDTH = 640;
const MAP_HEIGHT = 300;
const TILE_SIZE = 256;
/** Double-density tiles, drawn at 256px, so the map stays sharp on paper. */
const TILE_URL = STILL_MAP_TILES.url;
const PIN_RED = '#dc2626';

const acrossPercent = (px: number) => `${(px / MAP_WIDTH) * 100}%`;
const downPercent = (px: number) => `${(px / MAP_HEIGHT) * 100}%`;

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
  pins: PrintMapPoint[];
  label: string;
  loading: 'lazy' | 'eager';
}

/** A full-width map: the tiles that cover the box around `center`, with a pin per point. */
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
        width: '100%',
        aspectRatio: `${MAP_WIDTH} / ${MAP_HEIGHT}`,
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
            left: acrossPercent(tile.x),
            top: downPercent(tile.y),
            // A hair over a full tile, so rounding never leaves a white line between two.
            width: `calc(${acrossPercent(TILE_SIZE)} + 0.5px)`,
            height: `calc(${downPercent(TILE_SIZE)} + 0.5px)`,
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
            // The tip of the pin, at its bottom centre, sits on the point.
            style={{
              position: 'absolute',
              left: acrossPercent(px.x - left),
              top: downPercent(px.y - top),
              marginLeft: '-7px',
              marginTop: '-20px',
            }}
          >
            <path
              d="M7 0C3.1 0 0 3.1 0 7c0 5 7 13 7 13s7-8 7-13c0-3.9-3.1-7-7-7z"
              fill={PIN_RED}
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
        {STILL_MAP_TILES.attribution}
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

  return (
    <div className="print-mini-map">
      <StaticTileMap
        center={centerOf(points)}
        zoom={points.length > 1 ? zoomToFit(points) : zoom}
        pins={points}
        label={label ? `Map of ${label}` : 'Place map'}
        loading={loading}
      />
    </div>
  );
}
