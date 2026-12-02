import { useUnits } from '../../hooks/useUnits';
import type { WeatherDisplay } from '../../types/weather';
import { hasWeatherTemperature, weatherSummary } from '../../utils/chronicleWeather';
import Icon from '../ui/Icon';

interface ChronicleWeatherChipProps {
  weather: WeatherDisplay | null | undefined;
}

/**
 * A day's weather in the day header: icon plus high / low in the user's units. The conditions and
 * any precipitation sit in the title and aria-label. Renders nothing for a day with no forecast.
 */
export default function ChronicleWeatherChip({ weather }: ChronicleWeatherChipProps) {
  const { formatTemperature } = useUnits();
  if (!hasWeatherTemperature(weather)) return null;

  const high = weather.high !== null ? formatTemperature(weather.high) : null;
  const low = weather.low !== null ? formatTemperature(weather.low) : null;
  const text = high && low ? `${high} / ${low}` : (high ?? low);
  const label = `Weather: ${weatherSummary(weather, (value) => formatTemperature(value))}`;

  return (
    <span
      data-testid="chronicle-weather-chip"
      title={label}
      aria-label={label}
      role="img"
      className="shrink-0 inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums bg-cream dark:bg-navy-900 border border-gray-200 dark:border-dusk-700 text-slate dark:text-dusk-300"
    >
      <Icon name={weather.icon} size={14} />
      <span aria-hidden="true">{text}</span>
    </span>
  );
}
