import { lazy, Suspense, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import locationService from '../../services/location.service';
import transportationService from '../../services/transportation.service';
import type { AgendaItem } from '../../utils/dayAgenda';
import type { Location } from '../../types/location';
import type { Transportation } from '../../types/transportation';
import type { PlacesStatus } from '../../hooks/useTripAgendaData';
import { legsBetweenPlaces, withoutExcludedPlaces } from '../../utils/placesBounds';

// Leaflet is large; keep it out of the landing page's first chunk.
const AgendaMap = lazy(() => import('../agenda/AgendaMap'));
const PlacesVisitedMapContainer = lazy(() => import('../PlacesVisitedMapContainer'));
const PhotosMapView = lazy(() => import('../PhotosMapView'));

export type MapScope = 'today' | 'trip' | 'photos' | 'all';

interface TodayMapProps {
  /** Today's agenda on the current trip. Empty when no trip is under way. */
  agenda: AgendaItem[];
  activeKey: string | null;
  onSelect: (key: string) => void;
  /** Whether a trip is in progress today, i.e. whether "Today" means anything. */
  hasToday: boolean;
  /** The current or next trip's places and legs, for the "This trip" scope. */
  tripLocations: Location[];
  tripTransportation: Transportation[];
  /** No pin of today's is drawn until the places are in: only they say which are excluded. */
  placesStatus: PlacesStatus;
  hasTrip: boolean;
  /** The current or next trip, for the "Photos" scope. */
  tripId: number | null;
}

const SCOPE_LABELS: Record<MapScope, string> = {
  today: 'Today',
  trip: 'This trip',
  photos: 'Photos',
  all: 'All trips',
};

function MapFallback() {
  return (
    <div className="h-full rounded-xl bg-white/60 dark:bg-navy-800/60 border border-primary-500/10 dark:border-navy-700 animate-pulse" />
  );
}

/** A map with nothing pinned on it yet: still a map, with a short note saying why it is empty. */
function EmptyMap({
  message,
  locations = [],
  actionLabel,
  actionTo,
}: {
  message: string;
  locations?: Location[];
  actionLabel?: string;
  actionTo?: string;
}) {
  return (
    <div className="relative h-full rounded-xl overflow-hidden border border-primary-500/10 dark:border-navy-700">
      <PlacesVisitedMapContainer locations={locations} transportation={[]} />
      <div
        className={`${
          actionLabel && actionTo ? 'pointer-events-auto' : 'pointer-events-none'
        } absolute inset-x-3 bottom-3 z-[400] mx-auto w-fit max-w-xs rounded-lg bg-white/95 dark:bg-navy-800/95 px-3 py-2 text-center text-sm text-slate dark:text-dusk-400 shadow-sm flex flex-col items-center gap-1.5`}
      >
        <p>{message}</p>
        {actionLabel && actionTo && (
          <Link
            to={actionTo}
            className="text-sm font-medium text-primary-600 dark:text-gold hover:underline"
          >
            {actionLabel}
          </Link>
        )}
      </div>
    </div>
  );
}

function hasCoords(locations: Location[]): boolean {
  return locations.some((location) => location.latitude != null && location.longitude != null);
}

/**
 * The map half of the Home screen, with a scope switch. It opens on the
 * narrowest scope that actually has coordinates to plot: today's pins during
 * a trip, otherwise the active/planning trip when it has mapped places,
 * otherwise the places of every trip. Photos shows where the trip's photos
 * were taken. Today and This trip leave out places marked "exclude from map",
 * with the lines to them; All trips shows every place and leg on purpose.
 */
export default function TodayMap({
  agenda,
  activeKey,
  onSelect,
  hasToday,
  tripLocations: allTripLocations,
  tripTransportation: allTripTransportation,
  placesStatus,
  hasTrip,
  tripId,
}: TodayMapProps) {
  const tripLocations = useMemo(() => withoutExcludedPlaces(allTripLocations), [allTripLocations]);
  const tripTransportation = useMemo(
    () => legsBetweenPlaces(allTripTransportation, tripLocations),
    [allTripTransportation, tripLocations]
  );
  const mapAgenda = useMemo(
    () =>
      agenda.map((item) => ({
        ...item,
        point: item.pointHidden ? null : item.point,
        endPoint: item.endPointHidden ? null : item.endPoint,
      })),
    [agenda]
  );
  const tripHasCoords = hasCoords(tripLocations);
  const scopes: MapScope[] = [
    ...(hasToday ? (['today'] as const) : []),
    ...(hasTrip && tripHasCoords ? (['trip'] as const) : []),
    ...(tripId != null ? (['photos'] as const) : []),
    'all',
  ];
  const placesPending = placesStatus === 'pending';
  const todayHasPins =
    placesStatus === 'success' && mapAgenda.some((item) => item.point !== null || item.endPoint !== null);
  // Only numbered items can have a pin, so an untimed meal does not count.
  const todayHasHiddenPlaces = agenda.some(
    (item) => item.number > 0 && (item.pointHidden || item.endPointHidden)
  );
  const defaultScope: MapScope =
    hasToday && (todayHasPins || placesPending) ? 'today' : hasTrip && tripHasCoords ? 'trip' : 'all';

  // Null until the user picks one for the current trip, so switching trips or loading data
  // always snaps to the new trip's best scope (Today -> This trip -> All trips).
  const [chosenState, setChosenState] = useState<{
    tripId: number | null;
    scope: MapScope;
  } | null>(null);
  const chosen = chosenState && chosenState.tripId === tripId ? chosenState.scope : null;
  const scope = chosen && scopes.includes(chosen) ? chosen : defaultScope;

  const { data: allPlaces } = useQuery({
    queryKey: ['today-map', 'all-places'],
    queryFn: async () => {
      const [locations, transportation] = await Promise.all([
        locationService.getAllTripLocations(),
        transportationService.getAllTransportation(),
      ]);
      return { locations, transportation };
    },
    enabled: scope === 'all',
    staleTime: 5 * 60 * 1000,
  });

  return (
    <div className="h-full flex flex-col gap-2">
      {scopes.length > 1 && (
        <div
          role="group"
          aria-label="Map shows"
          className="flex-none self-start inline-flex rounded-lg border border-primary-500/15 dark:border-navy-700 bg-white dark:bg-navy-800 p-0.5"
        >
          {scopes.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={scope === option}
              onClick={() => setChosenState({ tripId, scope: option })}
              className={`min-h-[36px] px-3 text-sm font-medium rounded-md transition-colors ${
                scope === option
                  ? 'bg-primary-50 dark:bg-navy-700 text-primary-700 dark:text-white'
                  : 'text-slate dark:text-dusk-400 hover:text-primary-600 dark:hover:text-white'
              }`}
            >
              {SCOPE_LABELS[option]}
            </button>
          ))}
        </div>
      )}

      <div className="flex-1 min-h-0">
        <Suspense fallback={<MapFallback />}>
          {scope === 'today' &&
            (placesPending ? (
              <MapFallback />
            ) : todayHasPins ? (
              <AgendaMap items={mapAgenda} activeKey={activeKey} onSelect={onSelect} className="h-full" />
            ) : (
              <EmptyMap
                locations={tripLocations}
                message={
                  agenda.length === 0
                    ? 'Nothing planned for today yet.'
                    : placesStatus === 'error'
                    ? 'Couldn\u2019t load today\u2019s places. Reload the page to try again.'
                    : todayHasHiddenPlaces
                    ? 'Today\u2019s places are excluded from the map.'
                    : 'Add a place to today\u2019s items to see them here.'
                }
              />
            ))}

          {scope === 'trip' &&
            (tripHasCoords ? (
              <div className="h-full rounded-xl overflow-hidden border border-primary-500/10 dark:border-navy-700">
                <PlacesVisitedMapContainer locations={tripLocations} transportation={tripTransportation} />
              </div>
            ) : (
              <EmptyMap message="This trip has no places with coordinates yet." />
            ))}

          {scope === 'photos' && tripId != null && (
            // PhotosMapView sizes its own map and says so when no photo has a place.
            // The empty state is shrunk to the box and drops its icon and hint on phones.
            <div className="h-full overflow-y-auto [&>.h-96]:h-full [&>.h-96]:p-3 [&>.h-96>svg]:hidden [&>.h-96>p:last-child]:hidden sm:[&>.h-96>svg]:block sm:[&>.h-96>p:last-child]:block">
              <PhotosMapView tripId={tripId} fetchAllPhotos showLegend={false} />
            </div>
          )}

          {scope === 'all' &&
            (!allPlaces ? (
              <MapFallback />
            ) : hasCoords(allPlaces.locations) ? (
              <div className="h-full rounded-xl overflow-hidden border border-primary-500/10 dark:border-navy-700">
                <PlacesVisitedMapContainer
                  locations={allPlaces.locations}
                  transportation={allPlaces.transportation}
                />
              </div>
            ) : (
              <EmptyMap
                message="Places you add to trips will appear here."
                actionLabel={tripId != null ? 'Open trip' : 'Plan a trip'}
                actionTo={tripId != null ? `/trips/${tripId}` : '/trips/new'}
              />
            ))}
        </Suspense>
      </div>
    </div>
  );
}
