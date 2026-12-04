import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChroniclePrintHost, { ChroniclePrintable } from '../ChroniclePrintable';
import ChroniclePrintMenu from '../ChroniclePrintMenu';
import { testBlock } from './chronicleTestBlocks';

const museum = testBlock('activity-1', {
  title: 'Museum',
  subtitle: 'Culture',
  time: '2027-03-01T01:00:00.000Z',
  allDay: false,
  timezone: 'Asia/Tokyo',
  confirmationNumber: 'ABC123',
  cost: 2000,
  currency: 'JPY',
  notes: 'Bring a **ticket**',
});
const flight = testBlock('transportation-2', {
  entityType: 'transportation',
  title: 'Flight to Osaka',
  time: '2027-03-02T14:00:00.000Z',
  allDay: false,
  timezone: 'America/New_York',
});

describe('ChroniclePrintable', () => {
  it('prints every day with each time in its own zone', () => {
    render(
      <ChroniclePrintable
        tripTitle="Japan"
        tripTimezone="Asia/Tokyo"
        defaultCurrency="JPY"
        days={[
          { day: '2027-03-01', dayNumber: 1, blocks: [museum] },
          { day: '2027-03-02', dayNumber: 2, blocks: [flight] },
          { day: '2027-03-03', dayNumber: 3, blocks: [] },
        ]}
        unscheduled={[testBlock('activity-9', { title: 'Hike', unscheduled: true })]}
      />
    );
    const root = screen.getByTestId('chronicle-printable');
    expect(within(root).getByRole('heading', { name: 'Japan' })).toBeInTheDocument();
    expect(within(root).getByText('Day 1')).toBeInTheDocument();
    expect(within(root).getByText('Museum')).toBeInTheDocument();
    expect(within(root).getByText(/10:00 AM/)).toBeInTheDocument(); // Tokyo
    expect(within(root).getByText(/9:00 AM/)).toBeInTheDocument(); // New York, 14:00 UTC in March
    expect(within(root).getByText('Confirmation number: ABC123')).toBeInTheDocument();
    expect(within(root).getByText('Nothing planned.')).toBeInTheDocument();
    expect(within(root).getByText('No day yet')).toBeInTheDocument();
    expect(within(root).getByText(/Hike/)).toBeInTheDocument();
  });

  it('prints a time range for items with an end, each end in its own zone', () => {
    const activity = testBlock('activity-3', {
      title: 'Tour',
      time: '2027-03-01T09:00:00.000Z',
      allDay: false,
      timezone: 'Europe/London',
      raw: { name: 'Tour', notes: null, cost: null, currency: null, start: '2027-03-01T09:00:00.000Z', endTime: '2027-03-01T10:00:00.000Z' },
    });
    const train = testBlock('transportation-4', {
      entityType: 'transportation',
      title: 'Train',
      time: '2027-03-01T09:00:00.000Z',
      allDay: false,
      timezone: 'Europe/London',
      raw: { name: '', notes: null, cost: null, currency: null, start: '2027-03-01T09:00:00.000Z', arrivalTime: '2027-03-01T11:30:00.000Z', endTimezone: 'Europe/Paris' },
    });
    render(
      <ChroniclePrintable
        tripTitle="Trip"
        tripTimezone="Europe/London"
        defaultCurrency="GBP"
        days={[{ day: '2027-03-01', dayNumber: 1, blocks: [activity, train] }]}
      />
    );
    const times = Array.from(document.querySelectorAll('.print-item-time')).map((n) => n.textContent ?? '');
    expect(times[0]).toBe('9:00 AM to 10:00 AM');
    expect(times[1]).toMatch(/^9:00 AM to 12:30 PM \S+$/);
  });

  it('groups untimed items under "Also today" with no time text', () => {
    const expense = testBlock('expense-5', { entityType: 'expense', title: 'Ramen bill', time: null });
    const stay = testBlock('lodging-6', { entityType: 'lodging', title: 'Staying at Hotel', time: null });
    render(
      <ChroniclePrintable
        tripTitle="Japan"
        tripTimezone="Asia/Tokyo"
        defaultCurrency="JPY"
        days={[{ day: '2027-03-01', dayNumber: 1, blocks: [expense, museum, stay] }]}
      />
    );
    const root = screen.getByTestId('chronicle-printable');
    expect(within(root).getByText('Also today')).toBeInTheDocument();
    expect(within(root).queryByText('All day')).not.toBeInTheDocument();
    const titles = Array.from(root.querySelectorAll('.print-item-title, .print-also-today')).map((n) => n.textContent);
    expect(titles).toEqual(['Museum', 'Also today', 'Ramen bill', 'Staying at Hotel']);
    const items = root.querySelectorAll('.print-item');
    expect(items[1].querySelector('.print-item-time')).toBeNull();
  });

  it('omits the "Also today" heading when nothing is timed, and keeps "All day" for a real all-day activity', () => {
    const expense = testBlock('expense-5', { entityType: 'expense', title: 'Ramen bill', time: null });
    const allDay = testBlock('activity-7', {
      title: 'Festival',
      time: null,
      raw: { name: 'Festival', notes: null, cost: null, currency: null, start: '2027-03-01T00:00:00.000Z' },
    });
    render(
      <ChroniclePrintable
        tripTitle="Japan"
        tripTimezone="Asia/Tokyo"
        defaultCurrency="JPY"
        days={[{ day: '2027-03-01', dayNumber: 1, blocks: [expense, allDay] }]}
      />
    );
    expect(screen.queryByText('Also today')).not.toBeInTheDocument();
    expect(screen.getAllByText('All day')).toHaveLength(1);
  });

  it('does not repeat the kind or the place in the subtitle', () => {
    const sight = testBlock('activity-8', {
      title: 'View',
      subtitle: 'sightseeing · Shibuya Sky',
      time: '2027-03-01T01:00:00.000Z',
      timezone: 'Asia/Tokyo',
      place: { id: 1, name: 'Shibuya Sky', city: null },
    });
    const meal = testBlock('food-9', { entityType: 'food', title: 'Lunch', subtitle: 'Food log · Meal' });
    render(
      <ChroniclePrintable
        tripTitle="Japan"
        tripTimezone="Asia/Tokyo"
        defaultCurrency="JPY"
        days={[{ day: '2027-03-01', dayNumber: 1, blocks: [sight, meal] }]}
      />
    );
    const root = screen.getByTestId('chronicle-printable');
    expect(root.textContent).toContain('sightseeing');
    expect(root.textContent?.match(/Shibuya Sky/g)).toHaveLength(1);
    expect(root.textContent).toContain('Place: Shibuya Sky');
    expect(root.querySelectorAll('.print-item-subtitle')).toHaveLength(1);
  });

  it('names a zone only when it differs from the trip zone', () => {
    const tour = testBlock('activity-3', {
      title: 'Tour',
      time: '2027-03-01T01:00:00.000Z',
      allDay: false,
      timezone: 'Asia/Tokyo',
      raw: { name: 'Tour', notes: null, cost: null, currency: null, start: '', endTime: '2027-03-01T03:00:00.000Z' },
    });
    render(
      <ChroniclePrintable
        tripTitle="Japan"
        tripTimezone="Asia/Tokyo"
        defaultCurrency="JPY"
        days={[{ day: '2027-03-01', dayNumber: 1, blocks: [tour, flight] }]}
      />
    );
    const times = Array.from(document.querySelectorAll('.print-item-time')).map((n) => n.textContent ?? '');
    expect(times[0]).toBe('10:00 AM to 12:00 PM');
    expect(times[1]).toMatch(/^9:00 AM \S+$/);
  });

  it('labels a single-day print with its day', () => {
    render(
      <ChroniclePrintable
        tripTitle="Japan"
        tripTimezone="Asia/Tokyo"
        defaultCurrency="JPY"
        days={[{ day: '2027-03-02', dayNumber: 2, blocks: [flight] }]}
      />
    );
    expect(screen.getByText(/^Day 2 · /)).toBeInTheDocument();
    expect(screen.queryByText('No day yet')).not.toBeInTheDocument();
  });
});

describe('ChroniclePrintHost', () => {
  afterEach(() => vi.restoreAllMocks());

  it('mounts under the print wrapper, opens the print dialog and unmounts when done', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    const onDone = vi.fn();
    render(
      <ChroniclePrintHost
        tripTitle="Japan"
        tripTimezone="Asia/Tokyo"
        defaultCurrency="JPY"
        days={[{ day: '2027-03-01', dayNumber: 1, blocks: [museum] }]}
        onDone={onDone}
      />
    );
    expect(document.body.querySelector('.print-itinerary-wrapper .print-itinerary')).not.toBeNull();
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(onDone).not.toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe('ChroniclePrintMenu', () => {
  it('offers this day and the whole trip', async () => {
    const user = userEvent.setup();
    const onPrint = vi.fn();
    render(<ChroniclePrintMenu dayLabel="Day 3" onPrint={onPrint} />);
    await user.click(screen.getByRole('button', { name: 'Print' }));
    await user.click(screen.getByRole('button', { name: 'This day (Day 3)' }));
    expect(onPrint).toHaveBeenLastCalledWith('day');
    expect(screen.queryByRole('button', { name: 'Whole trip' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Print' }));
    await user.click(screen.getByRole('button', { name: 'Whole trip' }));
    expect(onPrint).toHaveBeenLastCalledWith('trip');
  });
});
