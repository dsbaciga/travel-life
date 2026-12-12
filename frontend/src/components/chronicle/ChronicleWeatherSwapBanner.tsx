import type { WeatherSwapSuggestion } from '../../utils/chroniclePlanB';
import Icon from '../ui/Icon';

interface ChronicleWeatherSwapBannerProps {
  dayLabel: string;
  conditions?: string | null;
  suggestion: WeatherSwapSuggestion;
  isSwapping?: boolean;
  onSwap: (suggestion: WeatherSwapSuggestion) => void;
  onDismiss: () => void;
}

/**
 * Contextual rainy-day banner suggesting a one-click swap between a scheduled outdoor
 * activity and an indoor/Plan B backup sitting in the Triage tray.
 */
export default function ChronicleWeatherSwapBanner({
  dayLabel,
  conditions,
  suggestion,
  isSwapping = false,
  onSwap,
  onDismiss,
}: ChronicleWeatherSwapBannerProps) {
  const weatherWord = conditions ? `${conditions} forecast` : 'Rain forecast';

  return (
    <div
      data-testid="chronicle-weather-swap-banner"
      role="region"
      aria-label="Rainy-day backup suggestion"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200 bg-sky-50/80 px-3.5 py-2.5 text-sm dark:border-sky-500/30 dark:bg-sky-950/30"
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
          <Icon name="cloud" size={16} />
        </span>
        <div className="min-w-0">
          <p className="text-charcoal dark:text-warm-gray">
            <span className="font-semibold">{weatherWord}</span> for {dayLabel} — swap{' '}
            <span className="font-semibold">{suggestion.outdoor.title}</span> with{' '}
            {suggestion.explicit ? 'your Plan B ' : 'indoor idea '}
            <span className="font-semibold">{suggestion.backup.title}</span>?
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => onSwap(suggestion)}
          disabled={isSwapping}
          className="btn btn-secondary btn-sm"
        >
          {isSwapping ? 'Swapping…' : 'Swap'}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          disabled={isSwapping}
          aria-label="Dismiss weather swap suggestion"
          className="btn-ghost-sm !px-2"
        >
          <Icon name="close" size={16} />
        </button>
      </div>
    </div>
  );
}
