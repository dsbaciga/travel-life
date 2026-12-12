import { useUnits } from '../../hooks/useUnits';
import Switch from '../ui/Switch';
import { RECORDED_ROUTE_COLOR } from './RecordedRouteLayer';

interface RecordedRouteControlsProps {
  show: boolean;
  onShowChange: (next: boolean) => void;
  distanceMeters: number;
  scope: 'day' | 'trip';
}

/**
 * "Show recorded route" with a small legend and the distance, under the Chronicle map. The caller
 * renders it only when a route exists.
 */
export default function RecordedRouteControls({ show, onShowChange, distanceMeters, scope }: RecordedRouteControlsProps) {
  const units = useUnits();
  return (
    <div className="panel-tight divide-y divide-gray-100 py-0 dark:divide-dusk-700" data-testid="recorded-route-controls">
      <Switch
        checked={show}
        onChange={onShowChange}
        label="Show recorded route"
        description={`${units.formatDistance(distanceMeters / 1000)} recorded ${scope === 'day' ? 'on this day' : 'on this trip'}`}
      />
      {show && (
        <ul
          aria-label="Map legend"
          className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-xs text-slate dark:text-dusk-400"
        >
          <li className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="inline-block h-1 w-6 rounded"
              style={{ backgroundColor: RECORDED_ROUTE_COLOR }}
            />
            Where you went
          </li>
          <li className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="inline-block w-6 border-t-2 border-dashed"
              style={{ borderColor: '#D97706' }}
            />
            Planned
          </li>
        </ul>
      )}
    </div>
  );
}
