import { useMemo, useState } from 'react';
import { MapContainer, Marker, Popup } from 'react-leaflet';
import { LatLngBounds } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '../../utils/mapUtils';
import AppTileLayer from '../AppTileLayer';
import MapUnmountGuard from '../map/MapUnmountGuard';
import RouteReplayPlayer from '../map/RouteReplayPlayer';
import Icon from '../ui/Icon';
import type { PublicTrip } from '../../services/share.service';
import { buildPublicReplayKeyframes } from '../../utils/routeReplay';

export function PublicTripMap({ trip }: { trip: PublicTrip }) {
  const [replayOpen, setReplayOpen] = useState(false);
  const points = useMemo(
    () =>
      trip.locations.filter(
        (location) =>
          location.latitude !== null &&
          location.longitude !== null &&
          !location.excludeFromMap
      ),
    [trip.locations]
  );
  const replayKeyframes = useMemo(() => buildPublicReplayKeyframes(trip), [trip]);

  const bounds = useMemo(() => {
    if (points.length === 0) return null;
    return new LatLngBounds(
      points.map((p) => [p.latitude as number, p.longitude as number] as [number, number])
    ).pad(0.2);
  }, [points]);

  if (points.length === 0 || !bounds) return null;

  return (
    <section aria-label="Trip map" className="rounded-2xl overflow-hidden border border-primary-100 dark:border-dusk-700 shadow-sm">
      {replayKeyframes.length >= 2 && (
        <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-primary-100 dark:border-dusk-700 bg-white/90 dark:bg-navy-800/90">
          <span className="text-xs font-medium text-slate dark:text-dusk-300">
            {replayOpen
              ? `Journey replay · ${replayKeyframes.length} stops`
              : `${points.length} mapped ${points.length === 1 ? 'place' : 'places'}`}
          </span>
          <button
            type="button"
            onClick={() => setReplayOpen((open) => !open)}
            aria-pressed={replayOpen}
            className="btn-ghost-sm"
          >
            <Icon name={replayOpen ? 'map' : 'play'} size={15} />
            {replayOpen ? 'Static map' : 'Replay journey'}
          </button>
        </div>
      )}
      <div className={`${replayOpen ? 'h-[340px] sm:h-[420px]' : 'h-[280px] sm:h-[360px]'} relative z-0`}>
        {replayOpen && replayKeyframes.length >= 2 ? (
          <RouteReplayPlayer
            keyframes={replayKeyframes}
            isPublic
            autoPlay
            heightClassName="h-full"
            onClose={() => setReplayOpen(false)}
          />
        ) : (
          <MapContainer
            bounds={bounds}
            scrollWheelZoom={false}
            style={{ height: '100%', width: '100%' }}
            className="z-0"
          >
            <AppTileLayer forceOpenStreetMap />
            <MapUnmountGuard />
            {points.map((location) => (
              <Marker
                key={location.id}
                position={[location.latitude as number, location.longitude as number]}
              >
                <Popup>
                  <div className="text-sm">
                    <strong>{location.name}</strong>
                    {location.category && (
                      <div className="text-xs text-gray-500">{location.category}</div>
                    )}
                  </div>
                </Popup>
              </Marker>
            ))}
          </MapContainer>
        )}
      </div>
    </section>
  );
}
