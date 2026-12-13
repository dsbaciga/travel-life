import SegmentedControl from '../ui/SegmentedControl';

export type ChronicleViewMode = 'day' | 'board' | 'trip';

interface ChronicleViewModeToggleProps {
  value: ChronicleViewMode;
  onChange: (mode: ChronicleViewMode) => void;
  /** Include the multi-day side-by-side Board view (desktop only). */
  showBoard?: boolean;
  className?: string;
}

const BASE_OPTIONS: Array<{ value: ChronicleViewMode; label: string }> = [
  { value: 'day', label: 'Day' },
  { value: 'trip', label: 'Whole trip' },
];

const DESKTOP_OPTIONS: Array<{ value: ChronicleViewMode; label: string }> = [
  { value: 'day', label: 'Day' },
  { value: 'board', label: 'Board' },
  { value: 'trip', label: 'Whole trip' },
];

/** Switches the stream between one day, side-by-side multi-day board (desktop), and every day in one scroll. */
export default function ChronicleViewModeToggle({
  value,
  onChange,
  showBoard = false,
  className = '',
}: ChronicleViewModeToggleProps) {
  const options = showBoard ? DESKTOP_OPTIONS : BASE_OPTIONS;
  const effectiveValue = !showBoard && value === 'board' ? 'day' : value;

  return (
    <SegmentedControl
      options={options}
      value={effectiveValue}
      onChange={onChange}
      ariaLabel={showBoard ? 'Day, board, or whole trip' : 'Day or whole trip'}
      className={className}
    />
  );
}
