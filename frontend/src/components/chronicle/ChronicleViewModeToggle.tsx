import SegmentedControl from '../ui/SegmentedControl';

export type ChronicleViewMode = 'day' | 'trip';

interface ChronicleViewModeToggleProps {
  value: ChronicleViewMode;
  onChange: (mode: ChronicleViewMode) => void;
  className?: string;
}

const OPTIONS: Array<{ value: ChronicleViewMode; label: string }> = [
  { value: 'day', label: 'Day' },
  { value: 'trip', label: 'Whole trip' },
];

/** Switches the stream between one day at a time and every day in one scroll. */
export default function ChronicleViewModeToggle({ value, onChange, className = '' }: ChronicleViewModeToggleProps) {
  return (
    <SegmentedControl
      options={OPTIONS}
      value={value}
      onChange={onChange}
      ariaLabel="Day or whole trip"
      className={className}
    />
  );
}
