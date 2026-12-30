import { lazy, Suspense, type ReactNode } from 'react';
import type { Transportation } from '../../types/transportation';
import type { AgendaItem } from '../../utils/dayAgenda';
import type { ReplayKeyframe } from '../../utils/routeReplay';
import LoadingSpinner from '../LoadingSpinner';
import DayMap from './DayMap';
import type { MapScope } from './chronicleStreamUtils';

const TripMap = lazy(() => import('../TripMap'));
const RouteReplayPlayer = lazy(() => import('../map/RouteReplayPlayer'));
const PhotosMapView = lazy(() => import('../PhotosMapView'));

interface ChronicleActiveMapProps {
  tripId: number;
  mapScope: MapScope;
  heightClass: string;
  slot?: 'panel' | 'modal';
  mapFullscreen: boolean;
  replayOpen: boolean;
  replayPhotosReady: boolean;
  replayKeyframes: ReplayKeyframe[];
  onCloseReplay: () => void;
  transportation: Transportation[];
  agendaItems: AgendaItem[];
  activeKey: string | null;
  onSelectBlock: (key: string) => void;
  recordedRouteLayer: ReactNode;
}

export function ChronicleActiveMap({
  tripId,
  mapScope,
  heightClass,
  slot = 'panel',
  mapFullscreen,
  replayOpen,
  replayPhotosReady,
  replayKeyframes,
  onCloseReplay,
  transportation,
  agendaItems,
  activeKey,
  onSelectBlock,
  recordedRouteLayer,
}: ChronicleActiveMapProps) {
  if (mapScope === 'trip') {
    if (replayOpen && replayKeyframes.length >= 2) {
      // The side panel and the expanded map both call this; only one player may be mounted.
      if (slot === 'panel' && mapFullscreen) {
        return (
          <div className={`flex ${heightClass} items-center justify-center p-4 text-center text-sm text-slate dark:text-dusk-300`}>
            The replay is playing in the expanded map.
          </div>
        );
      }
      if (!replayPhotosReady) {
        return <LoadingSpinner label="Loading route replay…" className={heightClass} />;
      }
      return (
        <Suspense fallback={<LoadingSpinner label="Loading route replay…" className={heightClass} />}>
          <RouteReplayPlayer
            keyframes={replayKeyframes}
            autoPlay
            heightClassName="h-full"
            onClose={onCloseReplay}
          />
        </Suspense>
      );
    }
    return (
      <Suspense fallback={<LoadingSpinner label="Loading the trip map…" className={heightClass} />}>
        <TripMap transportations={transportation} height="100%">
          {recordedRouteLayer}
        </TripMap>
      </Suspense>
    );
  }

  if (mapScope === 'photos') {
    return (
      <Suspense fallback={<LoadingSpinner label="Loading the photo map…" className={heightClass} />}>
        <PhotosMapView tripId={tripId} fetchAllPhotos fill />
      </Suspense>
    );
  }

  return (
    <DayMap
      heightClass={heightClass}
      items={agendaItems}
      activeKey={activeKey}
      onSelect={onSelectBlock}
      className="h-full"
    >
      {recordedRouteLayer}
    </DayMap>
  );
}
