import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import AgendaList from './AgendaList';
import AgendaMap from './AgendaMap';
import type { AgendaItem } from '../../utils/dayAgenda';
import { nextBookings } from '../../utils/nextBookings';
import type { Transportation } from '../../types/transportation';
import type { Lodging } from '../../types/lodging';

const item = (over: Partial<AgendaItem>): AgendaItem => ({
  key: 'activity-1',
  number: 1,
  type: 'activity',
  entityId: 1,
  title: 'Museum',
  subtitle: null,
  time: '2026-05-10T01:00:00Z',
  timezone: 'Asia/Tokyo',
  allDay: false,
  point: { latitude: 35.68, longitude: 139.76 },
  endPoint: null,
  ...over,
});

const items: AgendaItem[] = [
  item({}),
  item({ key: 'activity-2', number: 2, entityId: 2, title: 'Free time', point: null, time: null, allDay: true }),
  item({
    key: 'transportation-3',
    number: 3,
    type: 'transportation',
    entityId: 3,
    title: 'Tokyo to Kyoto',
    point: { latitude: 35.68, longitude: 139.76 },
    endPoint: { latitude: 35.01, longitude: 135.77 },
  }),
];

describe('AgendaList', () => {
  it('numbers every row, shows times in the item timezone and flags rows without a place', () => {
    render(<AgendaList items={items} />);

    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    // 01:00Z is 10:00 in Tokyo.
    expect(rows[0]).toHaveTextContent('1');
    expect(rows[0]).toHaveTextContent('10:00 AM');
    expect(rows[0]).not.toHaveTextContent('no place set');
    expect(rows[1]).toHaveTextContent('All day');
    expect(rows[1]).toHaveTextContent('no place set');
  });

  it('counts a leg with coordinates only for its destination as having a place', () => {
    render(<AgendaList items={[item({ type: 'transportation', point: null, endPoint: { latitude: 40.47, longitude: -3.56 } })]} />);
    expect(screen.getByRole('listitem')).not.toHaveTextContent('no place set');
  });

  it('reports hover and activation', () => {
    const onActiveChange = vi.fn();
    const onOpen = vi.fn();
    render(<AgendaList items={items} onActiveChange={onActiveChange} onOpen={onOpen} />);

    const row = screen.getByRole('button', { name: /Tokyo to Kyoto/ });
    fireEvent.mouseEnter(row);
    expect(onActiveChange).toHaveBeenLastCalledWith('transportation-3');
    fireEvent.click(row);
    expect(onOpen).toHaveBeenCalledWith(items[2]);
  });

  it('lists untimed items under a heading, without a number', () => {
    render(
      <AgendaList
        alsoLabel="Also today"
        items={[
          item({}),
          item({ key: 'food-9', number: 0, type: 'food', entityId: 9, title: 'Ramen Ya', point: null, time: null, allDay: true }),
        ]}
      />
    );
    expect(screen.getByRole('heading', { name: 'Also today' })).toBeInTheDocument();
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent('Ramen Ya');
    expect(rows[1]).not.toHaveTextContent('no place set');
  });

  it('shows the empty message for a day with nothing on it', () => {
    render(<AgendaList items={[]} emptyMessage="Nothing today." />);
    expect(screen.getByText('Nothing today.')).toBeInTheDocument();
  });
});

describe('AgendaMap', () => {
  it('draws one numbered pin per item that has a place, using the list numbers', async () => {
    const { container } = render(<AgendaMap items={items} className="h-64" />);

    await waitFor(() => {
      expect(container.querySelectorAll('.agenda-pin')).toHaveLength(2);
    });
    const numbers = [...container.querySelectorAll('.agenda-pin')].map((pin) => pin.textContent);
    // Item 2 has no place, so its number is skipped on the map, not reassigned.
    expect(numbers).toEqual(['1', '3']);
  });

  it('pins where a flight lands, but not a connection the next flight already pins', async () => {
    const jfk = { latitude: 40.64, longitude: -73.78 };
    const flights = [
      item({ key: 't-1', number: 1, type: 'transportation', point: { latitude: 35.88, longitude: -78.79 }, endPoint: jfk, toName: 'JFK' }),
      item({ key: 't-2', number: 2, type: 'transportation', point: jfk, endPoint: { latitude: 40.47, longitude: -3.56 }, toName: 'Madrid' }),
    ];
    const onSelect = vi.fn();
    const { container } = render(<AgendaMap items={flights} onSelect={onSelect} className="h-64" />);

    await waitFor(() => expect(container.querySelectorAll('.agenda-pin')).toHaveLength(2));
    const arrivals = container.querySelectorAll('.agenda-arrival-pin');
    expect(arrivals).toHaveLength(1);
    expect(arrivals[0]).toHaveTextContent('2');
    expect(arrivals[0]).toHaveAttribute('title', '2. Arrive at Madrid');
    fireEvent.click(arrivals[0]);
    expect(onSelect).toHaveBeenCalledWith('t-2');
  });

  it('gives legs that end at the same place one pin with both numbers, and reaches each by clicking', async () => {
    const end = { latitude: 40.47, longitude: -3.56 };
    const legs = [
      item({ key: 't-1', number: 1, type: 'transportation', point: { latitude: 41.38, longitude: 2.17 }, endPoint: end, toName: 'Madrid' }),
      item({ key: 't-3', number: 3, type: 'transportation', point: { latitude: 37.39, longitude: -5.98 }, endPoint: end, toName: 'Madrid' }),
    ];
    const onSelect = vi.fn();
    const { container, rerender } = render(<AgendaMap items={legs} onSelect={onSelect} className="h-64" />);
    await waitFor(() => expect(container.querySelectorAll('.agenda-arrival-pin')).toHaveLength(1));
    const pin = () => container.querySelector('.agenda-arrival-pin') as HTMLElement;
    expect(pin()).toHaveTextContent('1, 3');
    fireEvent.click(pin());
    expect(onSelect).toHaveBeenLastCalledWith('t-1');
    rerender(<AgendaMap items={legs} activeKey="t-1" onSelect={onSelect} className="h-64" />);
    fireEvent.click(pin());
    expect(onSelect).toHaveBeenLastCalledWith('t-3');
  });

  it('pins the destination of a leg whose origin has no coordinates', async () => {
    const { container } = render(
      <AgendaMap
        items={[item({ type: 'transportation', point: null, endPoint: { latitude: 40.47, longitude: -3.56 } })]}
        className="h-64"
      />
    );
    await waitFor(() => expect(container.querySelectorAll('.agenda-arrival-pin')).toHaveLength(1));
  });

  it('explains an empty map instead of rendering one', () => {
    const { container } = render(
      <AgendaMap items={[item({ point: null })]} className="h-64" />
    );
    expect(container.querySelector('.leaflet-container')).toBeNull();
    expect(screen.getByText(/No pins to show yet/)).toBeInTheDocument();
  });
});

describe('nextBookings', () => {
  const now = Date.parse('2026-05-10T00:00:00Z');
  const leg = (id: number, departureTime: string | null): Transportation =>
    ({ id, type: 'train', departureTime, startTimezone: null, carrier: null, vehicleNumber: null, fromLocationName: 'A', toLocationName: 'B' }) as Transportation;
  const stay = (id: number, checkInDate: string | null): Lodging =>
    ({ id, type: 'hotel', name: `Hotel ${id}`, checkInDate, timezone: null }) as Lodging;

  it('returns upcoming bookings soonest first, skipping past and undated ones', () => {
    const rows = nextBookings(
      [leg(1, '2026-05-09T10:00:00Z'), leg(2, '2026-05-12T10:00:00Z'), leg(3, null)],
      [stay(4, '2026-05-11T06:00:00Z'), stay(5, '2026-05-20T06:00:00Z'), stay(6, '2026-05-30T06:00:00Z')],
      () => 'UTC',
      3,
      now
    );
    expect(rows.map((row) => row.key)).toEqual(['l-4', 't-2', 'l-5']);
  });
});
