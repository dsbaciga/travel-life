import { CARTO_TILE_URLS } from '../../lib/tileUtils';
import { mappablePlaces, type StoryPlace } from '../../utils/tripStory';

const WIDTH = 720;
const HEIGHT = 240;
const TILE = 256;
const TILE_URL = CARTO_TILE_URLS.light.replace('.png', '@2x.png');

interface Point {
  latitude: number;
  longitude: number;
}

function worldPixel(p: Point, zoom: number): { x: number; y: number } {
  const size = TILE * 2 ** zoom;
  const lat = (Math.max(-85.0511, Math.min(85.0511, p.latitude)) * Math.PI) / 180;
  return {
    x: ((p.longitude + 180) / 360) * size,
    y: ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * size,
  };
}

function zoomToFit(points: Point[]): number {
  if (points.length < 2) return 14;
  for (let zoom = 15; zoom > 1; zoom--) {
    const px = points.map((p) => worldPixel(p, zoom));
    const xs = px.map((p) => p.x);
    const ys = px.map((p) => p.y);
    if (Math.max(...xs) - Math.min(...xs) <= WIDTH - 120 && Math.max(...ys) - Math.min(...ys) <= HEIGHT - 90) {
      return zoom;
    }
  }
  return 1;
}

interface StoryDayMapProps {
  places: StoryPlace[];
  label: string;
}

/**
 * A small still map of a day's stops: ordinary map tiles with numbered pins, no map library.
 * Tiles load lazily, and a still image prints. Sized in percentages so it scales with the page.
 */
export default function StoryDayMap({ places, label }: StoryDayMapProps) {
  const points = mappablePlaces(places);
  if (points.length === 0) return null;

  const lats = points.map((p) => p.latitude);
  const lngs = points.map((p) => p.longitude);
  const center = {
    latitude: (Math.max(...lats) + Math.min(...lats)) / 2,
    longitude: (Math.max(...lngs) + Math.min(...lngs)) / 2,
  };
  const zoom = zoomToFit(points);
  const c = worldPixel(center, zoom);
  const left = c.x - WIDTH / 2;
  const top = c.y - HEIGHT / 2;
  const perSide = 2 ** zoom;

  const tiles: Array<{ key: string; src: string; x: number; y: number }> = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + WIDTH) / TILE); tx++) {
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + HEIGHT) / TILE); ty++) {
      if (ty < 0 || ty >= perSide) continue;
      const wrapped = ((tx % perSide) + perSide) % perSide;
      tiles.push({
        key: `${tx}/${ty}`,
        src: TILE_URL.replace('{z}', String(zoom)).replace('{x}', String(wrapped)).replace('{y}', String(ty)),
        x: tx * TILE - left,
        y: ty * TILE - top,
      });
    }
  }

  return (
    <div
      role="img"
      aria-label={label}
      data-testid="story-day-map"
      className="relative w-full overflow-hidden rounded-xl border border-gray-200 bg-parchment dark:border-dusk-700 dark:bg-navy-800 dark:opacity-90 print:break-inside-avoid"
      style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}
    >
      {tiles.map((t) => (
        <img
          key={t.key}
          src={t.src}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute max-w-none"
          style={{
            left: `${(t.x / WIDTH) * 100}%`,
            top: `${(t.y / HEIGHT) * 100}%`,
            width: `${(TILE / WIDTH) * 100}%`,
            height: `${(TILE / HEIGHT) * 100}%`,
          }}
        />
      ))}
      {points.map((p, index) => {
        const px = worldPixel(p, zoom);
        return (
          <span
            key={p.key}
            data-testid="story-map-pin"
            aria-hidden="true"
            className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-full items-center justify-center rounded-full border-2 border-white bg-primary-600 text-xs font-bold text-white shadow"
            style={{
              left: `${((px.x - left) / WIDTH) * 100}%`,
              top: `${((px.y - top) / HEIGHT) * 100}%`,
            }}
          >
            {index + 1}
          </span>
        );
      })}
      <span className="absolute bottom-0 right-0 bg-white/80 px-1 text-[9px] leading-3 text-gray-700">
        © OpenStreetMap contributors © CARTO
      </span>
    </div>
  );
}
