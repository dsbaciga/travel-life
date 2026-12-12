import type { ReactNode } from 'react';
import { useRecordedRoute, useShowRecordedRoute } from '../../hooks/useRecordedRoute';
import RecordedRouteControls from './RecordedRouteControls';
import RecordedRouteLayer from './RecordedRouteLayer';

interface Options {
  tripId: number;
  userId: number | null | undefined;
  /** The Chronicle map's scope; the photo map has no route. */
  mapScope: 'day' | 'trip' | 'photos';
  selectedDay: string;
  tripTimezone: string;
  /** Whether the day map has pins to frame; without any, the route frames the map. */
  hasPins: boolean;
}

/**
 * What the Chronicle's Map tab adds for the user's recorded route: the layer to draw inside the
 * day or trip map and the switch with its legend. Both are null when there is no route to show,
 * so a trip nobody recorded looks exactly as before.
 */
export function useChronicleRecordedRoute({
  tripId,
  userId,
  mapScope,
  selectedDay,
  tripTimezone,
  hasPins,
}: Options): { layer: ReactNode; controls: ReactNode } {
  const scope = mapScope === 'trip' ? 'trip' : 'day';
  const [show, setShow] = useShowRecordedRoute(userId);
  const { available, route } = useRecordedRoute(tripId, scope, selectedDay, tripTimezone);

  if (mapScope === 'photos' || !available || !route) return { layer: null, controls: null };

  return {
    layer: show ? <RecordedRouteLayer segments={route.segments} fit={scope === 'trip' || !hasPins} /> : null,
    controls: (
      <RecordedRouteControls show={show} onShowChange={setShow} distanceMeters={route.distanceMeters} scope={scope} />
    ),
  };
}

export default useChronicleRecordedRoute;
