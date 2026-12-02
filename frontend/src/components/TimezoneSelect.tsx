import { useId } from 'react';
import { timezoneOptionsFor } from '../utils/timezone';

interface TimezoneSelectProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  helpText?: string;
  id?: string;
  /** Fits a compact form: small label, full width. */
  compact?: boolean;
}

/**
 * Reusable timezone select dropdown with common timezone options
 */
export default function TimezoneSelect({
  value,
  onChange,
  label = 'Timezone',
  helpText = 'If not specified, the trip\'s timezone will be used',
  id: providedId,
  compact = false,
}: TimezoneSelectProps) {
  const generatedId = useId();
  const fieldId = providedId || generatedId;

  return (
    // Capped: a timezone name never needs the full width of a form.
    <div className={compact ? undefined : 'max-w-sm'}>
      <label
        htmlFor={fieldId}
        className={
          compact
            ? 'block font-semibold text-slate dark:text-dusk-400 mb-1'
            : 'block text-sm font-medium text-gray-700 dark:text-dusk-300 mb-1'
        }
      >
        {label}
      </label>
      <select
        id={fieldId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={compact ? 'input w-full text-xs' : 'input'}
      >
        <option value="">-- Use Trip Timezone --</option>
        {timezoneOptionsFor(value).map(({ value: tzValue, label: tzLabel }) => (
          <option key={tzValue} value={tzValue}>
            {tzLabel}
          </option>
        ))}
      </select>
      {helpText && (
        <p className="text-xs text-gray-500 dark:text-dusk-400 mt-1">
          {helpText}
        </p>
      )}
    </div>
  );
}
