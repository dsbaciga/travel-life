import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import type { ReactNode } from 'react';
import ChronicleBoardView from '../ChronicleBoardView';
import ChronicleViewModeToggle from '../ChronicleViewModeToggle';
import type { ChronicleBlock } from '../../../utils/dayChronicle';
import type { DayRailSummary } from '../../../utils/chronicleDaySummary';
import type { WeatherDisplay } from '../../../types/weather';

function TestDndHost({ children }: { children: ReactNode }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  return <DndContext sensors={sensors}>{children}</DndContext>;
}

vi.mock('../../../hooks/useUnits', () => ({
  useUnits: () => ({
    formatTemperature: (v: number) => `${Math.round(v)}°F`,
    formatDistance: (km: number) => `${km.toFixed(1)} km`,
  }),
}));

function makeBlock(overrides: Partial<ChronicleBlock> & { key: string }): ChronicleBlock {
  return {
    number: 1,
    entityType: 'activity',
    entityId: 1,
    lens: 'activity',
    title: 'Sample Stop',
    subtitle: null,
    notes: null,
    time: '2026-10-14T10:00:00Z',
    timezone: 'UTC',
    allDay: false,
    cost: null,
    currency: null,
    rating: null,
    photoCount: 0,
    confirmationNumber: null,
    point: null,
    endPoint: null,
    ...overrides,
  };
}

describe('ChronicleBoardView', () => {
  const day1 = '2026-10-14';
  const day2 = '2026-10-15';
  const block1 = makeBlock({
    key: 'activity:1',
    entityId: 1,
    title: 'Fushimi Inari Walk',
    cost: 15,
    currency: 'USD',
    place: { id: 1, name: 'Fushimi Inari', city: 'Kyoto' },
  });
  const unscheduled = makeBlock({
    key: 'activity:2',
    entityId: 2,
    title: 'Nishiki Market',
    time: null,
    unscheduled: true,
    raw: { name: 'Nishiki Market', notes: null, cost: null, currency: null, start: null },
  });

  const summaries = new Map<string, DayRailSummary>([
    [
      day1,
      {
        primaryCity: 'Kyoto',
        weatherIcon: 'weatherClear',
        pacingLevel: 'light',
        itemCount: 1,
        hasWarning: false,
      },
    ],
    [
      day2,
      {
        primaryCity: null,
        weatherIcon: null,
        pacingLevel: 'empty',
        itemCount: 0,
        hasWarning: false,
      },
    ],
  ]);

  const weatherByDay: Record<string, WeatherDisplay> = {
    [day1]: {
      date: day1,
      high: 71,
      low: 58,
      conditions: 'Clear',
      icon: 'weatherClear',
      precipitation: 0,
      humidity: 50,
      windSpeed: 5,
      locationName: 'Kyoto',
      sunrise: null,
      sunset: null,
    },
  };

  it('renders pinned Triage column and day columns with city, weather, pacing, overlaps, and cards', async () => {
    const user = userEvent.setup();
    const onInspectBlock = vi.fn();
    const onOpenDay = vi.fn();
    const onAddToDay = vi.fn();
    const onAddNoDay = vi.fn();

    render(
      <TestDndHost>
        <ChronicleBoardView
          days={[day1, day2]}
          blocksByDay={new Map([[day1, [block1]], [day2, []]])}
          allBlocksByDay={new Map([[day1, [block1]], [day2, []]])}
          overlapsByDay={new Map([[day1, new Map([['activity:1', ['Other']], ['activity:9', ['Fushimi Inari Walk']]])]])}
          unscheduled={[unscheduled]}
          totalUnscheduledCount={1}
          summaries={summaries}
          weatherByDay={weatherByDay}
          todayKey={day1}
          selectedBlock={{ day: day1, key: block1.key }}
          displayCurrency="USD"
          canEdit
          dragEnabled
          getDayLabel={(d) => (d === day1 ? 'Day 1' : 'Day 2')}
          onInspectBlock={onInspectBlock}
          onOpenDay={onOpenDay}
          onAddToDay={onAddToDay}
          onAddNoDay={onAddNoDay}
        />
      </TestDndHost>
    );

    expect(screen.getByTestId('board-column-triage')).toBeInTheDocument();
    expect(screen.getByTestId(`board-column-${day1}`)).toBeInTheDocument();
    expect(screen.getByTestId(`board-column-${day2}`)).toBeInTheDocument();
    expect(screen.getByText('Kyoto')).toBeInTheDocument();
    expect(screen.getByText('71°F')).toBeInTheDocument();
    expect(screen.getByText('Relaxed')).toBeInTheDocument();
    expect(screen.getByText('2 overlapping')).toBeInTheDocument();
    expect(screen.getByText('Nishiki Market')).toBeInTheDocument();

    const selectedCard = screen.getByRole('button', { name: /Fushimi Inari Walk/i });
    expect(selectedCard).toHaveAttribute('aria-current', 'true');
    await user.click(selectedCard);
    expect(onInspectBlock).toHaveBeenCalledWith(day1, block1);

    await user.click(screen.getByText('Nishiki Market'));
    expect(onInspectBlock).toHaveBeenCalledWith(null, unscheduled);

    await user.click(screen.getByRole('button', { name: /Add to Day 2/i }));
    expect(onAddToDay).toHaveBeenCalledWith(day2);

    await user.click(screen.getByRole('button', { name: /Add idea/i }));
    expect(onAddNoDay).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Day 1 ·/i }));
    expect(onOpenDay).toHaveBeenCalledWith(day1);
  });

  it('hides edit controls and drag hint for view-only collaborators', () => {
    render(
      <TestDndHost>
        <ChronicleBoardView
          days={[day1]}
          blocksByDay={new Map([[day1, [block1]]])}
          overlapsByDay={new Map()}
          unscheduled={[unscheduled]}
          summaries={summaries}
          weatherByDay={weatherByDay}
          todayKey={null}
          selectedBlock={null}
          displayCurrency="USD"
          canEdit={false}
          dragEnabled={false}
          getDayLabel={() => 'Day 1'}
          onInspectBlock={vi.fn()}
          onOpenDay={vi.fn()}
          onAddToDay={vi.fn()}
          onAddNoDay={vi.fn()}
        />
      </TestDndHost>
    );

    expect(screen.getByTestId('board-column-triage')).toBeInTheDocument();
    expect(screen.queryByText(/drag onto a day/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add to Day 1/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add idea/i })).not.toBeInTheDocument();
  });

  it('shows empty-state message when the trip has no days', () => {
    render(
      <TestDndHost>
        <ChronicleBoardView
          days={[]}
          blocksByDay={new Map()}
          overlapsByDay={new Map()}
          unscheduled={[]}
          summaries={new Map()}
          weatherByDay={{}}
          todayKey={null}
          selectedBlock={null}
          displayCurrency="USD"
          canEdit
          dragEnabled
          getDayLabel={() => ''}
          onInspectBlock={vi.fn()}
          onOpenDay={vi.fn()}
          onAddToDay={vi.fn()}
          onAddNoDay={vi.fn()}
        />
      </TestDndHost>
    );

    expect(screen.getByText(/Add trip dates or schedule an item/i)).toBeInTheDocument();
  });

  it('shows filtered-empty hints while preserving unfiltered pacing', () => {
    render(
      <TestDndHost>
        <ChronicleBoardView
          days={[day1]}
          blocksByDay={new Map([[day1, []]])}
          allBlocksByDay={new Map([[day1, [block1]]])}
          overlapsByDay={new Map()}
          unscheduled={[]}
          totalUnscheduledCount={2}
          summaries={summaries}
          weatherByDay={weatherByDay}
          todayKey={null}
          selectedBlock={null}
          displayCurrency="USD"
          canEdit
          dragEnabled
          getDayLabel={() => 'Day 1'}
          onInspectBlock={vi.fn()}
          onOpenDay={vi.fn()}
          onAddToDay={vi.fn()}
          onAddNoDay={vi.fn()}
        />
      </TestDndHost>
    );

    expect(screen.getByText('2 ideas hidden by current filter.')).toBeInTheDocument();
    expect(screen.getByText('Nothing matches this filter.')).toBeInTheDocument();
    expect(screen.getByText('Relaxed')).toBeInTheDocument();
  });
});

describe('ChronicleViewModeToggle', () => {
  it('omits Board and adjusts aria-label when showBoard is false', () => {
    render(<ChronicleViewModeToggle value="board" onChange={vi.fn()} showBoard={false} />);
    expect(screen.getByRole('radiogroup', { name: 'Day or whole trip' })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Board' })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Day' })).toHaveAttribute('aria-checked', 'true');
  });

  it('includes Board when showBoard is true', () => {
    render(<ChronicleViewModeToggle value="board" onChange={vi.fn()} showBoard />);
    expect(screen.getByRole('radiogroup', { name: 'Day, board, or whole trip' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Board' })).toHaveAttribute('aria-checked', 'true');
  });
});
