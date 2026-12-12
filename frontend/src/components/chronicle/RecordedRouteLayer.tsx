import { useEffect } from 'react';
import { Polyline, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import type { LatLngTuple } from '../../types/tripTrack';

/** Teal and solid: planned legs are amber (and dashed between pins), so the two never read alike. */
export const RECORDED_ROUTE_COLOR = '#0D9488';
/** Light and dark map tiles both need an outline for the line to hold its own. */
const CASING_COLOR = '#FFFFFF';

interface RecordedRouteLayerProps {
  segments: LatLngTuple[][];
  /** Zoom to the route when it appears (used when there is nothing else to frame). */
  fit?: boolean;
}

function FitToRoute({ segments }: { segments: LatLngTuple[][] }) {
  const map = useMap();
  const signature = segments.map((s) => `${s.length}:${s[0]?.join(',')}`).join('|');
  useEffect(() => {
    const all = segments.flat();
    if (all.length === 0) return;
    map.fitBounds(L.latLngBounds(all), { padding: [40, 40], maxZoom: 16, animate: false });
    // `segments` is represented by `signature`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, map]);
  return null;
}

/** The recorded route as lines inside a Leaflet map: a white casing under a solid teal line. */
export default function RecordedRouteLayer({ segments, fit = false }: RecordedRouteLayerProps) {
  return (
    <>
      {fit && <FitToRoute segments={segments} />}
      {segments.map((positions, i) => (
        <Polyline
          key={`casing-${i}`}
          positions={positions}
          pathOptions={{ color: CASING_COLOR, weight: 7, opacity: 0.75, lineCap: 'round', lineJoin: 'round' }}
          interactive={false}
        />
      ))}
      {segments.map((positions, i) => (
        <Polyline
          key={`route-${i}`}
          positions={positions}
          pathOptions={{ color: RECORDED_ROUTE_COLOR, weight: 4, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }}
        >
          <Tooltip sticky>Recorded route</Tooltip>
        </Polyline>
      ))}
    </>
  );
}
