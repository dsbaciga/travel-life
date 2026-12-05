import { useId } from 'react';

interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  id?: string;
}

/** A labelled on/off setting. On is a primary fill (gold in dark mode), as the old hand-built switches were. */
export default function Switch({ checked, onChange, label, description, disabled = false, id }: SwitchProps) {
  const autoId = useId();
  const baseId = id ?? autoId;
  const labelId = `${baseId}-label`;
  const descId = `${baseId}-desc`;
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p id={labelId} className="text-sm font-medium text-charcoal dark:text-warm-gray">
          {label}
        </p>
        {description && (
          <p id={descId} className="text-sm text-slate dark:text-dusk-400">
            {description}
          </p>
        )}
      </div>
      <button
        type="button"
        id={baseId}
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={description ? descId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="focus-ring group inline-flex min-h-[44px] min-w-[44px] flex-shrink-0 cursor-pointer items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span
          className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
            checked ? 'bg-primary-600 dark:bg-gold' : 'bg-warm-gray dark:bg-dusk-600'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
              checked ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </span>
      </button>
    </div>
  );
}
