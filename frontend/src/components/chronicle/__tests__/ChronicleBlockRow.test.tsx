import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChronicleBlockRow, { ChronicleBlockList } from '../ChronicleBlockRow';
import ChronicleTripStream from '../ChronicleTripStream';
import { ChronicleDaylightLine } from '../ChronicleDaylightLine';
import { ChroniclePrintable } from '../ChroniclePrintable';
import { testBlock } from './chronicleTestBlocks';

const pin = { latitude: 35.7, longitude: 139.7 };
const block = testBlock('activity-1', { title: 'Museum', number: 3, point: pin, notes: 'Bring **cash** for the shop' });

describe('ChronicleBlockRow', () => {
  it('shows the map number unless told not to', () => {
    const { rerender } = render(
      <ChronicleBlockRow block={block} dayKey="2027-03-01" isSelected={false} displayCurrency="JPY" onClick={vi.fn()} />
    );
    expect(screen.getByText('3')).toBeInTheDocument();
    rerender(
      <ChronicleBlockRow
        block={block}
        dayKey="2027-03-01"
        isSelected={false}
        showNumber={false}
        displayCurrency="JPY"
        onClick={vi.fn()}
      />
    );
    expect(screen.queryByText('3')).not.toBeInTheDocument();
  });

  it('renders notes as Markdown only when asked', () => {
    const { rerender } = render(
      <ChronicleBlockRow block={block} dayKey="2027-03-01" isSelected={false} displayCurrency="JPY" onClick={vi.fn()} />
    );
    expect(screen.queryByText(/Bring/)).not.toBeInTheDocument();
    rerender(
      <ChronicleBlockRow
        block={block}
        dayKey="2027-03-01"
        isSelected={false}
        showNotes
        displayCurrency="JPY"
        onClick={vi.fn()}
      />
    );
    const bold = screen.getByText('cash');
    expect(bold.tagName).toBe('STRONG');
    expect(document.body.textContent).not.toContain('**');
  });

  it('reports a click, and tags the row with its day and key', async () => {
    const onClick = vi.fn();
    render(<ChronicleBlockRow block={block} dayKey="2027-03-01" isSelected displayCurrency="JPY" onClick={onClick} />);
    await userEvent.click(screen.getByRole('button', { name: /Museum/ }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-block-id="2027-03-01|activity-1"]')).not.toBeNull();
  });

  it('shows the inline Inspector with a way to close it', async () => {
    const onCloseInline = vi.fn();
    render(
      <ChronicleBlockRow
        block={block}
        dayKey="2027-03-01"
        isSelected
        displayCurrency="JPY"
        onClick={vi.fn()}
        inlineInspector={<div>Inspector body</div>}
        onCloseInline={onCloseInline}
      />
    );
    expect(screen.getByText('Inspector body')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close details' }));
    expect(onCloseInline).toHaveBeenCalled();
  });
});

describe('day labels outside the trip', () => {
  it('uses the labels the stream is given', () => {
    render(
      <ChronicleTripStream
        days={['2027-02-28', '2027-03-01']}
        blocksByDay={new Map()}
        overlapsByDay={new Map()}
        todayKey={null}
        selectedDay="2027-03-01"
        selectedKey={null}
        displayCurrency="JPY"
        inlineInspectKey={null}
        renderInspector={() => null}
        onSelectBlock={vi.fn()}
        getDayLabel={(day) => (day === '2027-02-28' ? 'Before the trip' : 'Day 1')}
        dayCountLabel="1 day, plus 1 outside the trip"
      />
    );
    expect(screen.getByRole('button', { name: /^Before the trip · / })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Day 1 · / })).toBeInTheDocument();
    expect(screen.getByText('1 day, plus 1 outside the trip')).toBeInTheDocument();
  });

  it('prints a day outside the trip with its label, not a number', () => {
    render(
      <ChroniclePrintable
        tripTitle="Japan"
        tripTimezone="Asia/Tokyo"
        defaultCurrency="JPY"
        days={[{ day: '2027-02-28', dayNumber: null, dayLabel: 'Before the trip', blocks: [] }]}
      />
    );
    expect(screen.getByText('Before the trip', { selector: '.print-day-number' })).toBeInTheDocument();
    expect(screen.getByText(/^Before the trip · /, { selector: '.print-dates' })).toBeInTheDocument();
    expect(screen.getByText('Nothing planned.')).toBeInTheDocument();
  });
});

describe('ChronicleBlockRow time, type and repetition', () => {
  const timed = testBlock('activity-2', {
    title: 'Sky deck',
    time: '2027-03-01T01:00:00.000Z',
    allDay: false,
    timezone: 'Asia/Tokyo',
  });

  it('shows the time on one line, with the zone only when it is not the trip zone', () => {
    const { rerender } = render(
      <ChronicleBlockRow
        block={timed}
        dayKey="2027-03-01"
        isSelected={false}
        displayCurrency="JPY"
        tripTimezone="Asia/Tokyo"
        onClick={vi.fn()}
      />
    );
    expect(screen.getByText('10:00 AM')).toBeInTheDocument();
    expect(screen.queryByText('GMT+9')).not.toBeInTheDocument();
    rerender(
      <ChronicleBlockRow
        block={timed}
        dayKey="2027-03-01"
        isSelected={false}
        displayCurrency="JPY"
        tripTimezone="Europe/Lisbon"
        onClick={vi.fn()}
      />
    );
    expect(screen.getByText('10:00 AM')).toBeInTheDocument();
    expect(screen.getByText('GMT+9')).toBeInTheDocument();
  });

  it('shows when a leg arrives, with the date when it runs past midnight', () => {
    const flight = testBlock('transportation-5', {
      title: 'New York to Tokyo',
      time: '2027-03-12T17:00:00.000Z',
      allDay: false,
      timezone: 'America/New_York',
      raw: {
        name: '', notes: null, cost: null, currency: null,
        start: '2027-03-12T17:00:00.000Z',
        arrivalTime: '2027-03-13T07:05:00.000Z',
        endTimezone: 'Asia/Tokyo',
      },
    });
    render(
      <ChronicleBlockRow
        block={flight}
        dayKey="2027-03-12"
        isSelected={false}
        displayCurrency="USD"
        tripTimezone="Asia/Tokyo"
        onClick={vi.fn()}
      />
    );
    expect(screen.getByText('Arrives 4:05 PM, Sat, Mar 13')).toBeInTheDocument();
  });

  it('names the kind for assistive tech and does not repeat it in the subtitle', () => {
    const expense = testBlock('expense-4', {
      title: 'Ramen',
      entityType: 'expense',
      subtitle: 'Expense · Food',
    });
    render(<ChronicleBlockRow block={expense} dayKey="2027-03-01" isSelected={false} displayCurrency="JPY" onClick={vi.fn()} />);
    expect(screen.getByText('Expense:', { selector: '.sr-only' })).toBeInTheDocument();
    expect(screen.getByText('Food')).toBeInTheDocument();
    expect(screen.queryByText('Expense · Food')).not.toBeInTheDocument();
  });

  it('leaves out the "Food log" subtitle, the "Mapped" word and a place the chip already shows', () => {
    const meal = testBlock('food-3', {
      title: 'Ramen at Ichiran',
      entityType: 'food',
      lens: 'food',
      subtitle: 'Food log',
      point: pin,
    });
    const activity = testBlock('activity-5', {
      title: 'Observation deck',
      subtitle: 'sightseeing · Shibuya Sky',
      point: pin,
      place: { id: 9, name: 'Shibuya Sky', city: 'Tokyo' },
    });
    render(
      <>
        <ChronicleBlockRow block={meal} dayKey="2027-03-01" isSelected={false} displayCurrency="JPY" onClick={vi.fn()} />
        <ChronicleBlockRow block={activity} dayKey="2027-03-01" isSelected={false} displayCurrency="JPY" onClick={vi.fn()} />
      </>
    );
    expect(screen.queryByText('Food log')).not.toBeInTheDocument();
    expect(screen.queryByText('Mapped')).not.toBeInTheDocument();
    expect(screen.getByText('sightseeing')).toBeInTheDocument();
  });

  it('numbers only a block that is on the map', () => {
    const noPin = testBlock('activity-6', { title: 'Wander', number: 4 });
    render(<ChronicleBlockRow block={noPin} dayKey="2027-03-01" isSelected={false} displayCurrency="JPY" onClick={vi.fn()} />);
    expect(screen.queryByText('4')).not.toBeInTheDocument();
  });

  it('reads a rating as "4 of 5 stars", not a string of glyphs', () => {
    const rated = testBlock('food-7', { title: 'Soba', entityType: 'food', lens: 'food', rating: 4 });
    render(<ChronicleBlockRow block={rated} dayKey="2027-03-01" isSelected={false} displayCurrency="JPY" onClick={vi.fn()} />);
    expect(screen.getByRole('img', { name: '4 of 5 stars' })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('\u2605');
  });

  describe('what a row announces', () => {
    const originalMatchMedia = window.matchMedia;
    const narrow = () => {
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })) as unknown as typeof window.matchMedia;
    };
    afterEach(() => {
      window.matchMedia = originalMatchMedia;
    });

    it('marks a row that opens inline details as expanded on a phone', () => {
      narrow();
      const { rerender } = render(
        <ChronicleBlockRow block={block} dayKey="2027-03-01" isSelected displayCurrency="JPY" onClick={vi.fn()} />
      );
      expect(screen.getByRole('button', { name: /Museum/ })).toHaveAttribute('aria-expanded', 'false');
      rerender(
        <ChronicleBlockRow
          block={block}
          dayKey="2027-03-01"
          isSelected
          displayCurrency="JPY"
          onClick={vi.fn()}
          inlineInspector={<div>Details body</div>}
        />
      );
      const row = screen.getByRole('button', { name: /Museum/ });
      expect(row).toHaveAttribute('aria-expanded', 'true');
      expect(row.getAttribute('aria-controls')).toBe('inline-details-2027-03-01-activity-1');
      expect(row).not.toHaveAttribute('aria-current');
    });

    it('marks the row Details is showing as current on desktop, with no expanded state', () => {
      const { rerender } = render(
        <ChronicleBlockRow block={block} dayKey="2027-03-01" isSelected displayCurrency="JPY" onClick={vi.fn()} />
      );
      const row = screen.getByRole('button', { name: /Museum/ });
      expect(row).toHaveAttribute('aria-current', 'true');
      expect(row).not.toHaveAttribute('aria-expanded');
      rerender(
        <ChronicleBlockRow block={block} dayKey="2027-03-01" isSelected={false} displayCurrency="JPY" onClick={vi.fn()} />
      );
      expect(screen.getByRole('button', { name: /Museum/ })).not.toHaveAttribute('aria-current');
    });

    it('shows the pin number for a leg pinned only at its destination', () => {
      const leg = testBlock('transportation-1', { title: 'To Madrid', number: 4, point: null, endPoint: pin });
      render(<ChronicleBlockRow block={leg} dayKey="2027-03-01" isSelected={false} displayCurrency="JPY" onClick={vi.fn()} />);
      expect(screen.getByRole('button', { name: /Map pin 4/ })).toBeInTheDocument();
    });

    it('names the map pin for a screen reader', () => {
      render(<ChronicleBlockRow block={block} dayKey="2027-03-01" isSelected={false} displayCurrency="JPY" onClick={vi.fn()} />);
      expect(screen.getByRole('button', { name: /Map pin 3/ })).toBeInTheDocument();
    });

    it('returns focus to the row when the inline panel closes', () => {
      narrow();
      const { rerender } = render(
        <ChronicleBlockRow
          block={block}
          dayKey="2027-03-01"
          isSelected
          displayCurrency="JPY"
          onClick={vi.fn()}
          inlineInspector={<button type="button">Inside</button>}
        />
      );
      screen.getByRole('button', { name: 'Inside' }).focus();
      rerender(
        <ChronicleBlockRow block={block} dayKey="2027-03-01" isSelected displayCurrency="JPY" onClick={vi.fn()} />
      );
      expect(screen.getByRole('button', { name: /Museum/ })).toHaveFocus();
    });
  });

  it('lists the rows, with the untimed ones in their own group', () => {
    render(
      <ChronicleBlockList
        blocks={[
          testBlock('activity-1', { title: 'Museum', time: '2027-03-01T01:00:00.000Z', allDay: false }),
          testBlock('expense-3', { title: 'Train pass', entityType: 'expense' }),
        ]}
        renderRow={(b) => <span>{b.title}</span>}
      />
    );
    expect(screen.getAllByRole('list')).toHaveLength(2);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(within(screen.getByRole('group', { name: 'Also today' })).getByText('Train pass')).toBeInTheDocument();
  });
});

describe('Also today', () => {
  const rows = [
    testBlock('activity-1', { title: 'Museum', time: '2027-03-01T01:00:00.000Z', allDay: false, point: pin, number: 2 }),
    testBlock('lodging-2', { title: 'Staying: Park Hotel', entityType: 'lodging', number: 1, point: pin }),
    testBlock('expense-3', { title: 'Train pass', entityType: 'expense', number: 3 }),
  ];

  it('lists items with no time under "Also today", after the timed ones', () => {
    render(
      <ChronicleBlockList
        blocks={rows}
        renderRow={(b) => (
          <ChronicleBlockRow key={b.key} block={b} dayKey="2027-03-01" isSelected={false} displayCurrency="JPY" onClick={vi.fn()} />
        )}
      />
    );
    const group = screen.getByRole('group', { name: 'Also today' });
    expect(within(group).getByText('Staying: Park Hotel')).toBeInTheDocument();
    expect(within(group).getByText('Train pass')).toBeInTheDocument();
    expect(within(group).queryByText('Museum')).not.toBeInTheDocument();
    expect(screen.queryByText('All day')).not.toBeInTheDocument();
    // The timed row comes first.
    const titles = screen.getAllByText(/Museum|Park Hotel|Train pass/).map((el) => el.textContent);
    expect(titles[0]).toBe('Museum');
  });

  it('shows no heading when nothing has a time', () => {
    render(
      <ChronicleBlockList
        blocks={rows.slice(2)}
        renderRow={(b) => (
          <ChronicleBlockRow key={b.key} block={b} dayKey="2027-03-01" isSelected={false} displayCurrency="JPY" onClick={vi.fn()} />
        )}
      />
    );
    expect(screen.queryByText('Also today')).not.toBeInTheDocument();
    expect(screen.getByText('Train pass')).toBeInTheDocument();
  });
});

describe('Daylight markers and dark-sky warnings', () => {
  it('renders chronological daylight markers in ChronicleBlockList and After sunset chip only outside selectMode', () => {
    const hike = testBlock('activity-9', {
      title: 'Evening Trail Walk',
      time: '2027-03-01T08:30:00.000Z',
      allDay: false,
    });
    const warning = {
      label: 'After sunset',
      note: 'Sunset is at 5:00 PM. This outdoor stop starts at 5:30 PM.',
      sunsetTime: '5:00 PM',
    };
    const markers = [
      {
        kind: 'sunset' as const,
        label: 'Sunset',
        iso: '2027-03-01T08:00:00.000Z',
        ms: Date.parse('2027-03-01T08:00:00.000Z'),
        timezone: 'UTC',
        showZone: false,
        insertBeforeIndex: 0,
      },
    ];

    // The same list, with the chip's row in or out of select mode.
    const list = (selectMode: boolean) => (
      <ChronicleBlockList
        blocks={[hike]}
        daylightMarkers={markers}
        renderDaylightMarker={(m) => <div data-testid={`daylight-${m.kind}`}>{m.label}</div>}
        renderRow={(b) => (
          <ChronicleBlockRow
            key={b.key}
            block={b}
            dayKey="2027-03-01"
            isSelected={false}
            displayCurrency="JPY"
            selectMode={selectMode}
            afterSunsetWarning={warning}
            onClick={vi.fn()}
          />
        )}
      />
    );
    const { rerender } = render(list(false));

    expect(screen.getByTestId('daylight-sunset')).toHaveTextContent('Sunset');
    expect(screen.getByText('After sunset')).toBeInTheDocument();

    rerender(list(true));
    expect(screen.getByText('Evening Trail Walk')).toBeInTheDocument();
    expect(screen.queryByText('After sunset')).not.toBeInTheDocument();
  });

  it('orders Golden hour before Now-Line and Sunset after Now-Line when sharing an insertBeforeIndex', () => {
    const eveningActivity = testBlock('activity-10', {
      title: 'Night Market',
      time: '2027-03-01T19:00:00.000Z',
      allDay: false,
    });
    const markers = [
      {
        kind: 'golden-hour' as const,
        label: 'Golden hour',
        iso: '2027-03-01T16:15:00.000Z',
        ms: Date.parse('2027-03-01T16:15:00.000Z'),
        timezone: 'UTC',
        showZone: false,
        insertBeforeIndex: 0,
      },
      {
        kind: 'sunset' as const,
        label: 'Sunset',
        iso: '2027-03-01T17:00:00.000Z',
        ms: Date.parse('2027-03-01T17:00:00.000Z'),
        timezone: 'UTC',
        showZone: false,
        insertBeforeIndex: 0,
      },
    ];

    render(
      <ChronicleBlockList
        blocks={[eveningActivity]}
        daylightMarkers={markers}
        renderDaylightMarker={(m) => <div data-testid={`daylight-${m.kind}`}>{m.label}</div>}
        nowLineIndex={0}
        nowMs={Date.parse('2027-03-01T16:30:00.000Z')}
        renderNowLine={() => <div data-testid="now-line">Now</div>}
        renderRow={(b) => <div data-testid="activity-row">{b.title}</div>}
      />
    );

    const list = screen.getByRole('list');
    expect(Array.from(list.children).map((li) => li.textContent)).toEqual([
      'Golden hour',
      'Now',
      'Sunset',
      'Night Market',
    ]);

    const goldenHourEl = screen.getByTestId('daylight-golden-hour');
    const nowEl = screen.getByTestId('now-line');
    const sunsetEl = screen.getByTestId('daylight-sunset');
    const activityEl = screen.getByTestId('activity-row');
    expect(goldenHourEl.compareDocumentPosition(nowEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(nowEl.compareDocumentPosition(sunsetEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sunsetEl.compareDocumentPosition(activityEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('orders trailing daylight markers chronologically around a trailing Now-Line', () => {
    const morningActivity = testBlock('activity-11', {
      title: 'Morning Walk',
      time: '2027-03-01T09:00:00.000Z',
      allDay: false,
    });
    const markers = [
      {
        kind: 'golden-hour' as const,
        label: 'Golden hour',
        iso: '2027-03-01T16:15:00.000Z',
        ms: Date.parse('2027-03-01T16:15:00.000Z'),
        timezone: 'UTC',
        showZone: false,
        insertBeforeIndex: 1,
      },
      {
        kind: 'sunset' as const,
        label: 'Sunset',
        iso: '2027-03-01T17:00:00.000Z',
        ms: Date.parse('2027-03-01T17:00:00.000Z'),
        timezone: 'UTC',
        showZone: false,
        insertBeforeIndex: 1,
      },
    ];

    render(
      <ChronicleBlockList
        blocks={[morningActivity]}
        daylightMarkers={markers}
        renderDaylightMarker={(m) => <div data-testid={`daylight-${m.kind}`}>{m.label}</div>}
        nowLineIndex={1}
        nowMs={Date.parse('2027-03-01T16:30:00.000Z')}
        renderNowLine={() => <div data-testid="now-line">Now</div>}
        renderRow={(b) => <div data-testid="activity-row">{b.title}</div>}
      />
    );

    const list = screen.getByRole('list');
    expect(Array.from(list.children).map((li) => li.textContent)).toEqual([
      'Morning Walk',
      'Golden hour',
      'Now',
      'Sunset',
    ]);
  });

  it('gives ChronicleDaylightLine an accessible separator role', () => {
    render(
      <ChronicleDaylightLine
        marker={{
          kind: 'sunset',
          label: 'Sunset',
          iso: '2027-03-01T17:00:00.000Z',
          ms: Date.parse('2027-03-01T17:00:00.000Z'),
          timezone: 'UTC',
          showZone: false,
          insertBeforeIndex: 0,
        }}
      />
    );
    expect(screen.getByRole('separator', { name: 'Sunset at 5:00 PM' })).toBeInTheDocument();
  });

  it('shows a daylight marker in its own zone, labelled, when the day is spent outside the trip zone', () => {
    // 08:40 UTC is 5:40 PM in Tokyo; the trip is in New York, where it would read 4:40 AM.
    render(
      <ChronicleDaylightLine
        marker={{
          kind: 'sunset',
          label: 'Sunset',
          iso: '2027-03-01T08:40:00.000Z',
          ms: Date.parse('2027-03-01T08:40:00.000Z'),
          timezone: 'Asia/Tokyo',
          showZone: true,
          insertBeforeIndex: 0,
        }}
      />
    );
    expect(screen.getByRole('separator', { name: 'Sunset at 5:40 PM GMT+9' })).toBeInTheDocument();
  });

  it('shows After sunset chip in ChronicleTripStream when an outdoor block runs past sunset', () => {
    const hike = testBlock('activity-12', {
      title: 'Ridge Hike',
      time: '2027-03-01T18:00:00.000Z',
      timezone: 'UTC',
      allDay: false,
    });
    render(
      <ChronicleTripStream
        days={['2027-03-01']}
        blocksByDay={new Map([['2027-03-01', [hike]]])}
        overlapsByDay={new Map()}
        todayKey={null}
        weatherByDay={{
          '2027-03-01': {
            date: '2027-03-01',
            high: 18,
            low: 10,
            conditions: 'Clear',
            icon: 'weatherClear',
            precipitation: 0,
            humidity: 45,
            windSpeed: 5,
            locationName: 'Kyoto',
            sunrise: '2027-03-01T06:00:00.000Z',
            sunset: '2027-03-01T17:15:00.000Z',
          },
        }}
        selectedDay="2027-03-01"
        selectedKey={null}
        displayCurrency="USD"
        tripTimezone="UTC"
        inlineInspectKey={null}
        renderInspector={() => null}
        onSelectBlock={vi.fn()}
      />
    );
    expect(screen.getByText('After sunset')).toBeInTheDocument();
  });
  it('judges a Tokyo day of a New York trip by Tokyo dates in ChronicleTripStream', () => {
    const hike = testBlock('activity-13', {
      title: 'Ridge Hike',
      time: '2027-03-01T01:00:00.000Z', // 10:00 AM JST, Mar 1; still Feb 28 in New York
      timezone: 'Asia/Tokyo',
      allDay: false,
    });
    const weather = (sunset: string) => ({
      date: '2027-03-01',
      high: 18,
      low: 10,
      conditions: 'Clear',
      icon: 'weatherClear' as const,
      precipitation: 0,
      humidity: 45,
      windSpeed: 5,
      locationName: 'Tokyo',
      sunrise: null,
      sunset,
    });
    const renderStream = (sunset: string) =>
      render(
        <ChronicleTripStream
          days={['2027-03-01']}
          blocksByDay={new Map([['2027-03-01', [hike]]])}
          overlapsByDay={new Map()}
          todayKey={null}
          weatherByDay={{ '2027-03-01': weather(sunset) }}
          selectedDay="2027-03-01"
          selectedKey={null}
          displayCurrency="USD"
          tripTimezone="America/New_York"
          inlineInspectKey={null}
          renderInspector={() => null}
          onSelectBlock={vi.fn()}
        />
      );
    // A sunset stored from weeks earlier must not flag the morning hike.
    const stale = renderStream('2027-02-05T08:40:00.000Z');
    expect(screen.queryByText('After sunset')).not.toBeInTheDocument();
    stale.unmount();
    // Sunset at 9:50 AM JST (a contrived early sunset on the right date) does.
    renderStream('2027-03-01T00:50:00.000Z');
    expect(screen.getByText('After sunset')).toBeInTheDocument();
  });
});
