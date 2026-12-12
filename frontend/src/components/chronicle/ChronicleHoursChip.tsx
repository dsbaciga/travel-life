import type { ActivityOpeningCheck } from '../../types/openingCheck';
import { describeOpeningCheck } from '../../utils/openingVerdict';
import Icon from '../ui/Icon';

const WARN =
  'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-400/30 dark:bg-amber-900/20 dark:text-amber-100';
const INFO = 'border-gray-200 bg-cream text-slate dark:border-dusk-700 dark:bg-navy-900 dark:text-dusk-300';

/** A small chip on a row: "Closed Mondays", "Closes 17:00". Nothing when the hours say nothing useful. */
export function ChronicleHoursChip({ check }: { check?: ActivityOpeningCheck | null }) {
  const text = describeOpeningCheck(check);
  if (!text) return null;
  return (
    <span
      data-testid="chronicle-hours-chip"
      title={text.note}
      className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${text.tone === 'warn' ? WARN : INFO}`}
    >
      <Icon name={text.tone === 'warn' ? 'alert' : 'schedule'} size={14} className="shrink-0" />
      <span className="truncate">{text.label}</span>
      <span className="sr-only">. {text.note}</span>
    </span>
  );
}

/** The same verdict as a sentence, for the Details panel. */
export function OpeningHoursNote({ check }: { check?: ActivityOpeningCheck | null }) {
  const text = describeOpeningCheck(check);
  if (!text) return null;
  return (
    <p
      data-testid="opening-hours-note"
      className={`flex items-start gap-2 rounded-xl border p-2.5 text-sm ${text.tone === 'warn' ? WARN : INFO}`}
    >
      <Icon name={text.tone === 'warn' ? 'alert' : 'schedule'} size={16} className="mt-0.5 shrink-0" />
      <span>{text.note}</span>
    </p>
  );
}
