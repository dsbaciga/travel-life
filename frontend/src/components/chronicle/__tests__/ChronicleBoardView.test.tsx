import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import type { ReactNode } from 'react';
import ChronicleBoardView, { type ChronicleBoardViewProps } from '../ChronicleBoardView';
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
    key: 'activity-1',
    entityId: 1,
    title: 'Fushimi Inari Walk',
    cost: 15,
    currency: 'USD',
    place: { id: 1, name: 'Fushimi Inari', city: 'Kyoto' },
  });
  const unscheduled = makeBlock({
    key: 'activity-2',
    entityId: 2,
    title: 'Nishiki Market',
    time: null,
    unscheduled: true,
    allDay: true,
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
          overlapsByDay={new Map([[day1, new Map([['activity-1', ['Other']], ['activity-9', ['Fushimi Inari Walk']]])]])}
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
          getDayAddLabel={(d) => `Add to ${d === day1 ? 'Day 1' : 'Day 2'}`}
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

    await user.click(screen.getByRole('button', { name: /Add item with no day/i }));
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
          getDayAddLabel={() => 'Add to Day 1'}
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
    expect(screen.queryByRole('button', { name: /Add item with no day/i })).not.toBeInTheDocument();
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
          getDayAddLabel={() => ''}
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
          getDayAddLabel={() => 'Add to Day 1'}
          onInspectBlock={vi.fn()}
          onOpenDay={vi.fn()}
          onAddToDay={vi.fn()}
          onAddNoDay={vi.fn()}
        />
      </TestDndHost>
    );

    expect(screen.getByText('2 items hidden by current filter.')).toBeInTheDocument();
    expect(screen.getByText('Nothing matches this filter.')).toBeInTheDocument();
    expect(screen.getByText('Relaxed')).toBeInTheDocument();
  });
});

describe('ChronicleBoardView details', () => {
  const day1 = '2026-10-14';
  const timed = makeBlock({
    key: 'activity-1',
    title: 'Museum',
    time: '2026-10-14T01:00:00Z',
    timezone: 'Asia/Tokyo',
    allDay: false,
  });
  const noDay = makeBlock({
    key: 'activity-2',
    entityId: 2,
    title: 'Nishiki Market',
    time: null,
    unscheduled: true,
    allDay: true,
  });

  const base = (overrides: Partial<ChronicleBoardViewProps> = {}): ChronicleBoardViewProps => ({
    days: [day1],
    blocksByDay: new Map([[day1, [timed]]]),
    overlapsByDay: new Map(),
    unscheduled: [],
    summaries: new Map(),
    weatherByDay: {},
    todayKey: null,
    selectedBlock: null,
    displayCurrency: 'USD',
    canEdit: true,
    dragEnabled: true,
    getDayLabel: () => 'Day 1',
    getDayAddLabel: () => 'Add to Day 1',
    onInspectBlock: vi.fn(),
    onOpenDay: vi.fn(),
    onAddToDay: vi.fn(),
    onAddNoDay: vi.fn(),
    ...overrides,
  });

  const renderBoard = (overrides: Partial<ChronicleBoardViewProps> = {}) =>
    render(
      <TestDndHost>
        <ChronicleBoardView {...base(overrides)} />
      </TestDndHost>
    );

  it('shows the zone when the item is not in the trip zone, and the home time when asked', () => {
    renderBoard({ tripTimezone: 'Europe/Paris', homeTimezone: 'America/Los_Angeles' });
    const column = screen.getByTestId(`board-column-${day1}`);
    expect(within(column).getByText('10:00 AM')).toBeInTheDocument();
    expect(within(column).getByText(/^(JST|GMT\+9)$/)).toBeInTheDocument();
    expect(within(column).getByTestId('home-time')).toHaveTextContent('Home time: 6:00 PM PDT');
  });

  it('shows no zone or home time when they match or are off', () => {
    renderBoard({ tripTimezone: 'Asia/Tokyo', homeTimezone: null });
    const column = screen.getByTestId(`board-column-${day1}`);
    expect(within(column).queryByText(/^(JST|GMT\+9)$/)).toBeNull();
    expect(within(column).queryByTestId('home-time')).toBeNull();
  });

  it('shows All day on a dated all-day card and the type label on an undated one', () => {
    const allDay = makeBlock({ key: 'activity-3', entityId: 3, title: 'Wander', allDay: true });
    renderBoard({ blocksByDay: new Map([[day1, [allDay]]]), unscheduled: [noDay], totalUnscheduledCount: 1 });
    expect(within(screen.getByTestId(`board-column-${day1}`)).getByText('All day')).toBeInTheDocument();
    const triage = screen.getByTestId('board-column-triage');
    expect(within(triage).queryByText('All day')).toBeNull();
    expect(within(triage).getByText('Activity')).toBeInTheDocument();
  });

  it('uses the footer label it is given', () => {
    renderBoard({ getDayAddLabel: () => 'Add to Dec 3' });
    expect(screen.getByRole('button', { name: /Add to Dec 3/i })).toBeInTheDocument();
  });

  it('marks every day column and clears the sticky Triage column when scrolled to', () => {
    renderBoard();
    const column = screen.getByTestId(`board-column-${day1}`);
    expect(column).toHaveAttribute('data-board-day', day1);
    expect(column.style.scrollMarginInlineStart).not.toBe('');
    expect(screen.getByTestId('chronicle-board-view')).toHaveAttribute('data-board-scroller');
  });

  it('says nothing is planned or in Triage once loading is done', () => {
    renderBoard({ blocksByDay: new Map([[day1, []]]) });
    expect(screen.getByText('Nothing planned yet.')).toBeInTheDocument();
    expect(screen.getByText(/^0 items/)).toBeInTheDocument();
    expect(screen.getByText(/Drop an item here/)).toBeInTheDocument();
  });

  it('makes no empty claims while the trip is still loading or failed', () => {
    renderBoard({ blocksByDay: new Map([[day1, []]]), dataPending: true });
    expect(screen.queryByText('Nothing planned yet.')).toBeNull();
    expect(screen.queryByText(/0 items/)).toBeNull();
    expect(screen.queryByText(/Drop an item here/)).toBeNull();
    expect(screen.queryByText(/Nothing with no day yet/)).toBeNull();
  });

  it('calls Triage contents items, not ideas', () => {
    renderBoard({ unscheduled: [noDay], totalUnscheduledCount: 1 });
    expect(screen.getByText(/1 item\b/)).toBeInTheDocument();
    expect(screen.queryByText(/idea/i)).toBeNull();
  });

  it('announces the overlap dot as text', () => {
    renderBoard({ overlapsByDay: new Map([[day1, new Map([['activity-1', ['Other']]])]]) });
    expect(screen.getByText('Overlaps with another item')).toHaveClass('sr-only');
  });

  it('uses the summary pacing level and its stop count', () => {
    renderBoard({
      summaries: new Map([
        [
          day1,
          { primaryCity: null, weatherIcon: null, pacingLevel: 'packed', itemCount: 7, hasWarning: false },
        ],
      ]),
    });
    expect(screen.getByText('Packed')).toBeInTheDocument();
    expect(screen.getByTitle('Packed (7 stops)')).toBeInTheDocument();
  });

  it('keeps the scheduled time in the pacing tooltip, from unfiltered blocks even with a lens active', () => {
    const long = makeBlock({
      key: 'activity-5',
      entityId: 5,
      title: 'Hike',
      time: '2026-10-14T08:00:00Z',
      raw: { endTime: '2026-10-14T11:30:00Z' } as ChronicleBlock['raw'],
    });
    renderBoard({
      blocksByDay: new Map([[day1, []]]),
      allBlocksByDay: new Map([[day1, [long]]]),
      summaries: new Map([
        [day1, { primaryCity: null, weatherIcon: null, pacingLevel: 'balanced', itemCount: 1, hasWarning: false }],
      ]),
    });
    expect(screen.getByTitle(/^Balanced \(1 stop, 3 h 30 min\)$/)).toBeInTheDocument();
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
