export type ChronicleViewMode = 'day' | 'trip';

interface ChronicleViewModeToggleProps {
  value: ChronicleViewMode;
  onChange: (mode: ChronicleViewMode) => void;
  className?: string;
}

const OPTIONS: Array<{ id: ChronicleViewMode; label: string }> = [
  { id: 'day', label: 'Day' },
  { id: 'trip', label: 'Whole trip' },
];

/** Switches the stream between one day at a time and every day in one scroll. */
export default function ChronicleViewModeToggle({ value, onChange, className = '' }: ChronicleViewModeToggleProps) {
  return (
    <div
      role="group"
      aria-label="Stream view"
      className={`grid grid-cols-2 gap-1 p-0.5 rounded-lg border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 text-xs ${className}`}
    >
      {OPTIONS.map((option) => (
        <button
          key={option.id}
          type="button"
          onClick={() => onChange(option.id)}
          aria-pressed={value === option.id}
          className={`min-h-[36px] px-3 rounded-md font-semibold transition-colors ${
            value === option.id
              ? 'bg-primary-600 dark:bg-gold text-white dark:text-navy-900'
              : 'text-slate dark:text-dusk-300 hover:text-charcoal dark:hover:text-white'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
