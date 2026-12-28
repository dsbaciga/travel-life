import { useEffect, useMemo, type ReactNode } from 'react';
import { MapContainer, Marker, Polyline, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import MapTouchGuard from '../map/MapTouchGuard';
import MapUnmountGuard from '../map/MapUnmountGuard';
import AppTileLayer from '../AppTileLayer';
import type { AgendaItem, AgendaPoint } from '../../utils/dayAgenda';
import { roundedPointKey } from '../../utils/dayGaps';

interface AgendaMapProps {
  items: AgendaItem[];
  /** Key of the row that is hovered or selected in the list. */
  activeKey?: string | null;
  onSelect?: (key: string) => void;
  /** Sizing for the map box. It must resolve to a real height. */
  className?: string;
  /** Extra Leaflet layers drawn inside the map (the recorded route). */
  children?: ReactNode;
}

// Dark text on gold: white on this gold fails contrast (see the style guide).
const PIN_FILL = '#FBBF24';
const PIN_TEXT = '#1C1917';
const LEG_COLOR = '#D97706';

function numberedIcon(number: number, active: boolean): L.DivIcon {
  const size = active ? 34 : 26;
  return L.divIcon({
    className: 'agenda-pin',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${PIN_FILL};color:${PIN_TEXT};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45)${
      active ? ',0 0 0 4px rgba(251,191,36,.35)' : ''
    };display:flex;align-items:center;justify-content:center;font:700 ${
      active ? 14 : 12
    }px/1 system-ui,sans-serif;">${number}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

/** Where legs end: their row numbers again, as a smaller outlined pin so it reads as the far end. */
function arrivalIcon(numbers: number[], active: boolean): L.DivIcon {
  const size = active ? 28 : 22;
  const text = numbers.join(', ');
  // A pill when several legs end here; one number keeps it a circle.
  const width = numbers.length > 1 ? Math.max(size, text.length * 7 + 12) : size;
  return L.divIcon({
    className: 'agenda-arrival-pin',
    html: `<div style="box-sizing:border-box;width:${width}px;height:${size}px;border-radius:9999px;background:#fff;color:${PIN_TEXT};border:3px solid ${LEG_COLOR};box-shadow:0 1px 4px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;white-space:nowrap;font:700 11px/1 system-ui,sans-serif;">${text}</div>`,
    iconSize: [width, size],
    iconAnchor: [width / 2, size / 2],
  });
}

function arrivalLabel(item: AgendaItem): string {
  return `${item.number}. ${item.toName ? `Arrive at ${item.toName}` : `${item.title} (arrival)`}`;
}

/** Fits the view to the pins whenever the set of pinned places changes. */
function FitToPoints({ points }: { points: [number, number][] }) {
  const map = useMap();
  // A string key so the effect runs when the places change, not on every render.
  const signature = points.map((p) => p.join(',')).join('|');

  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 13, { animate: false });
    } else {
      // Not animated: the Today list can navigate away right after the map mounts.
      map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 15, animate: false });
    }
    // `points` is represented by `signature`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, map]);

  return null;
}

/** Leaflet measures its box once; re-measure when the box is resized. */
function InvalidateOnResize() {
  const map = useMap();
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const container = map.getContainer();
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container);
    return () => observer.disconnect();
  }, [map]);
  return null;
}

/**
 * A map of one day's agenda. Each item with coordinates gets a pin carrying
 * the same number as its row in the list. Transport legs are drawn from
 * their start to their end, with an outlined pin at the end unless another
 * item is already pinned there (a connection, or the way back). Legs that end
 * at the same place share one pin with all their numbers. A faint dashed line joins the
 * pins in order.
 */
export default function AgendaMap({ items, activeKey, onSelect, className = 'h-full', children }: AgendaMapProps) {

  // Untimed items have number 0: they are listed under "Also today" and have no pin.
  const pinned = useMemo(() => items.filter((item) => (item.point !== null || item.endPoint !== null) && item.number > 0), [items]);

  const points = useMemo<[number, number][]>(() => {
    const all: [number, number][] = [];
    for (const item of pinned) {
      if (item.point) all.push([item.point.latitude, item.point.longitude]);
      if (item.endPoint) all.push([item.endPoint.latitude, item.endPoint.longitude]);
    }
    return all;
  }, [pinned]);

  // Where legs end, unless an item already starts there. Legs ending at one place share a pin.
  const arrivals = useMemo(() => {
    const startKeys = new Set(pinned.flatMap((item) => (item.point ? [roundedPointKey(item.point)] : [])));
    const byPlace = new Map<string, { point: AgendaPoint; items: AgendaItem[] }>();
    for (const item of pinned) {
      if (!item.endPoint) continue;
      const placeKey = roundedPointKey(item.endPoint);
      if (startKeys.has(placeKey)) continue;
      const group = byPlace.get(placeKey);
      if (group) group.items.push(item);
      else byPlace.set(placeKey, { point: item.endPoint, items: [item] });
    }
    return [...byPlace.entries()].map(([placeKey, group]) => ({ placeKey, ...group }));
  }, [pinned]);

  if (pinned.length === 0 && !children) {
    return (
      <div
        className={`${className} flex items-center justify-center rounded-xl border border-dashed border-primary-500/20 dark:border-navy-700 bg-white/60 dark:bg-navy-800/60 p-6 text-center`}
      >
        <p className="text-sm text-slate dark:text-dusk-400 max-w-xs">
          {items.length === 0
            ? 'Nothing to show on the map for this day.'
            : 'No pins to show yet. Link a place with map coordinates to an item and it will appear here.'}
        </p>
      </div>
    );
  }

  return (
    <div className={`${className} rounded-xl overflow-hidden border border-primary-500/10 dark:border-navy-700`}>
      <MapContainer
        center={points[0] ?? [0, 0]}
        zoom={12}
        scrollWheelZoom
        style={{ height: '100%', width: '100%' }}
        className="z-0"
      >
        <AppTileLayer />
        <FitToPoints points={points} />
        <InvalidateOnResize />
        <MapTouchGuard />
        <MapUnmountGuard />

        {points.length > 1 && (
          <Polyline
            positions={points}
            pathOptions={{ color: LEG_COLOR, weight: 2, opacity: 0.55, dashArray: '2 8', lineCap: 'round' }}
          />
        )}

        {pinned.map((item) =>
          item.point && item.endPoint ? (
            <Polyline
              key={`${item.key}-leg`}
              positions={[
                [item.point.latitude, item.point.longitude],
                [item.endPoint.latitude, item.endPoint.longitude],
              ]}
              pathOptions={{ color: LEG_COLOR, weight: 3, opacity: 0.9 }}
            />
          ) : null
        )}

        {arrivals.map(({ placeKey, point, items: legs }) => {
          const label = legs.map(arrivalLabel).join(', ');
          const activeIndex = legs.findIndex((leg) => leg.key === activeKey);
          const active = activeIndex >= 0;
          return (
            <Marker
              key={`arrival-${placeKey}`}
              position={[point.latitude, point.longitude]}
              icon={arrivalIcon(legs.map((leg) => leg.number), active)}
              zIndexOffset={active ? 900 : -100}
              // Clicking a shared pin again moves on to the next leg that ends here.
              eventHandlers={{ click: () => onSelect?.(legs[(activeIndex + 1) % legs.length].key) }}
              title={label}
            >
              <Tooltip direction="top" offset={[0, -12]}>
                {label}
              </Tooltip>
            </Marker>
          );
        })}

        {pinned.map((item) =>
          item.point ? (
            <Marker
              key={item.key}
              position={[item.point.latitude, item.point.longitude]}
              icon={numberedIcon(item.number, item.key === activeKey)}
              zIndexOffset={item.key === activeKey ? 1000 : 0}
              eventHandlers={{ click: () => onSelect?.(item.key) }}
              title={`${item.number}. ${item.title}`}
            >
              <Tooltip direction="top" offset={[0, -14]}>
                {item.number}. {item.title}
              </Tooltip>
            </Marker>
          ) : null
        )}
        {children}
      </MapContainer>
    </div>
  );
}
