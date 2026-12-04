import type { ChroniclePlace } from '../../utils/dayChronicle';
import { placeLabel } from '../../utils/placeFromGeocode';
import Icon from '../ui/Icon';

interface ChroniclePlaceChipProps {
  place?: ChroniclePlace | null;
  /** A transport's end place. */
  endPlace?: ChroniclePlace | null;
}

/** A small "name · city" chip for the place a Chronicle block is at (a journey shows "from to to"). */
export default function ChroniclePlaceChip({ place, endPlace }: ChroniclePlaceChipProps) {
  const places = [place, endPlace].filter((p): p is ChroniclePlace => Boolean(p));
  if (places.length === 0) return null;
  const label = places.map((p) => placeLabel(p)).join(' to ');
  return (
    <span
      data-testid="chronicle-place-chip"
      className="inline-flex max-w-full items-center gap-1 rounded-full border border-gray-200 bg-cream px-2 py-0.5 text-xs font-medium text-slate dark:border-dusk-700 dark:bg-navy-900 dark:text-dusk-300"
      title={label}
    >
      <Icon name="place" size={14} className="shrink-0" />
      <span className="place-name truncate">{label}</span>
    </span>
  );
}
