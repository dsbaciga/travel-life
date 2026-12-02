import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import ChronicleWeatherChip from '../ChronicleWeatherChip';
import { useAuthStore } from '../../../store/authStore';
import type { WeatherDisplay } from '../../../types/weather';

const day: WeatherDisplay = {
  date: '2027-03-01',
  high: 68,
  low: 50,
  conditions: 'Light rain',
  icon: 'weatherRain',
  precipitation: 3,
  humidity: null,
  windSpeed: null,
  sunrise: null,
  sunset: null,
};

function setSystem(measurementSystem: 'imperial' | 'metric') {
  useAuthStore.setState({
    user: { id: 1, measurementSystem } as unknown as ReturnType<typeof useAuthStore.getState>['user'],
  });
}

describe('ChronicleWeatherChip', () => {
  beforeEach(() => setSystem('imperial'));

  it('shows high and low in the user imperial units, with conditions and rain in the label', () => {
    render(<ChronicleWeatherChip weather={day} />);
    const chip = screen.getByTestId('chronicle-weather-chip');
    expect(chip).toHaveTextContent('68°F / 50°F');
    expect(chip).toHaveAttribute('aria-label', expect.stringContaining('Light rain'));
    expect(chip).toHaveAttribute('aria-label', expect.stringContaining('high 68°F'));
    expect(chip).toHaveAttribute('aria-label', expect.stringContaining('precipitation'));
    expect(chip).toHaveAttribute('title', chip.getAttribute('aria-label'));
  });

  it('follows a metric setting instead of a hard-coded scale', () => {
    setSystem('metric');
    render(<ChronicleWeatherChip weather={day} />);
    expect(screen.getByTestId('chronicle-weather-chip')).toHaveTextContent('20°C / 10°C');
  });

  it('keeps to one line so it fits a narrow day header', () => {
    render(<ChronicleWeatherChip weather={day} />);
    const chip = screen.getByTestId('chronicle-weather-chip');
    expect(chip).toHaveClass('whitespace-nowrap');
    expect(chip).toHaveClass('shrink-0');
  });

  it('renders nothing for a day with no forecast or no temperatures', () => {
    const { container, rerender } = render(<ChronicleWeatherChip weather={undefined} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ChronicleWeatherChip weather={{ ...day, high: null, low: null }} />);
    expect(container).toBeEmptyDOMElement();
  });
});
