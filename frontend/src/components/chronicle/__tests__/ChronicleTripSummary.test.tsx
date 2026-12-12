/**
 * Chronicle trip summary (the Overview's countdown, next bookings and local clock)
 *
 * Test cases:
 * - CTS-001: The countdown shows days to go for a Planning trip that has not started
 * - CTS-002: The countdown is absent with no start date, once started, and for Dream, Cancelled or In Progress trips
 * - CTS-003: Next bookings lists the soonest legs and stays, and a row reports the booking
 * - CTS-004: Next bookings is absent when nothing is ahead
 * - CTS-005: The local clock shows the trip time and home time when the zones differ
 * - CTS-006: The local clock is absent when the trip is in the home zone
 * - CTS-007: Plan has the countdown and bookings; Go has the clock; neither phase shows an empty block
 * - CTS-008: Plan without booking data shows no bookings block
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TripCountdown, UpcomingBookingsList, LocalClock } from '../ChronicleTripSummary';
import ChroniclePhasePanel, { type ChroniclePhasePanelProps } from '../ChroniclePhasePanel';
import { useAuthStore } from '../../../store/authStore';
import type { Transportation } from '../../../types/transportation';
import type { Lodging } from '../../../types/lodging';

const NOW = new Date('2027-02-20T00:00:00.000Z');

function setHomeZone(timezone: string) {
  useAuthStore.setState({
    user: { id: 1, timezone } as unknown as ReturnType<typeof useAuthStore.getState>['user'],
  });
}

const leg = {
  id: 5,
  type: 'flight',
  departureTime: '2027-03-01T01:00:00.000Z',
  startTimezone: 'Asia/Tokyo',
  fromLocationName: 'Lisbon',
  toLocationName: 'Tokyo',
  carrier: 'ANA',
  vehicleNumber: '105',
} as unknown as Transportation;
const stay = {
  id: 7,
  type: 'hotel',
  name: 'Hotel Alfama',
  checkInDate: '2027-03-02T06:00:00.000Z',
  timezone: 'Asia/Tokyo',
} as unknown as Lodging;
const pastLeg = { ...leg, id: 6, departureTime: '2027-02-01T01:00:00.000Z' } as Transportation;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  setHomeZone('UTC');
});

afterEach(() => {
  vi.useRealTimers();
  useAuthStore.setState({ user: null });
});

describe('TripCountdown', () => {
  it('CTS-001: counts the days to go', () => {
    render(<TripCountdown tripStartDate="2027-03-01" tripStatus="Planning" />);
    const block = screen.getByTestId('trip-countdown');
    expect(block).toHaveTextContent('9 days to go');
    expect(block).toHaveTextContent('About 1 week away.');
    expect(block).toHaveTextContent('Starts Mar 1, 2027.');
  });

  it('CTS-002: is absent when there is nothing to count down to', () => {
    const absent = (props: Parameters<typeof TripCountdown>[0]) => {
      const { unmount } = render(<TripCountdown {...props} />);
      expect(screen.queryByTestId('trip-countdown')).toBeNull();
      unmount();
    };
    absent({ tripStartDate: null, tripStatus: 'Planning' });
    absent({ tripStartDate: '2027-02-10', tripStatus: 'Planning' });
    absent({ tripStartDate: '2027-03-01', tripStatus: 'Dream' });
    absent({ tripStartDate: '2027-03-01', tripStatus: 'Cancelled' });
    absent({ tripStartDate: '2027-03-01', tripStatus: 'In Progress' });
    absent({ tripStartDate: '2027-03-01', tripStatus: undefined });
  });
});

describe('UpcomingBookingsList', () => {
  it('CTS-003: lists what is ahead, soonest first, and reports the booking that is chosen', async () => {
    const user = userEvent.setup();
    const onOpenBooking = vi.fn();
    render(
      <UpcomingBookingsList
        transportation={[pastLeg, leg]}
        lodging={[stay]}
        tripTimezone="Asia/Tokyo"
        onOpenBooking={onOpenBooking}
      />
    );
    const list = screen.getByTestId('upcoming-bookings');
    const rows = within(list).getAllByRole('button');
    // The leg in the past is skipped; the flight leaves before the stay's check-in.
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual(['Open Lisbon to Tokyo', 'Open Hotel Alfama']);
    await user.click(within(list).getByRole('button', { name: 'Open Hotel Alfama' }));
    expect(onOpenBooking).toHaveBeenCalledWith(expect.objectContaining({ entityType: 'lodging', entityId: 7 }));
  });

  it('CTS-004: is absent when nothing is ahead', () => {
    render(
      <UpcomingBookingsList transportation={[pastLeg]} lodging={[]} tripTimezone="Asia/Tokyo" onOpenBooking={vi.fn()} />
    );
    expect(screen.queryByTestId('upcoming-bookings')).toBeNull();
  });
});

describe('LocalClock', () => {
  it('CTS-005: shows the trip time and the home time', () => {
    setHomeZone('America/Los_Angeles');
    render(<LocalClock tripTimezone="Asia/Tokyo" />);
    const clock = screen.getByTestId('local-clock');
    // 9:00 AM Tokyo is 4:00 PM the day before in Los Angeles.
    expect(clock).toHaveTextContent('9:00 AM');
    expect(clock).toHaveTextContent('Home 4:00 PM');
    expect(clock).toHaveTextContent('+17 hours');
  });

  it('CTS-006: is absent when the trip is in the home zone', () => {
    setHomeZone('Asia/Tokyo');
    render(<LocalClock tripTimezone="Asia/Tokyo" />);
    expect(screen.queryByTestId('local-clock')).toBeNull();
  });
});

describe('ChroniclePhasePanel trip summary', () => {
  const baseProps: ChroniclePhasePanelProps = {
    phase: 'plan',
    tripTimezone: 'Asia/Tokyo',
    unscheduled: [],
    savedLinks: [],
    deadlines: [],
    totalPhotosCount: 0,
    journalCount: 0,
    inspectedKey: null,
    inlineInspectKey: null,
    renderInspector: () => null,
    onInspect: vi.fn(),
    onSchedule: vi.fn(),
    days: [],
    getDayLabel: (day) => day,
    onScheduleOnDay: vi.fn(),
    onAddNoDay: vi.fn(),
    noDayOpen: false,
    onNoDayOpenChange: vi.fn(),
    onUseSavedLink: vi.fn(),
    onImportBooking: vi.fn(),
    onOpenView: vi.fn(),
    onShare: vi.fn(),
  };

  it('CTS-007: puts the countdown and bookings in Plan and the clock in Go, only when they have something to say', () => {
    setHomeZone('America/Los_Angeles');
    const { rerender } = render(
      <ChroniclePhasePanel
        {...baseProps}
        tripStartDate="2027-03-01"
        tripStatus="Planning"
        transportation={[leg]}
        lodging={[stay]}
        onOpenBooking={vi.fn()}
      />
    );
    expect(screen.getByTestId('trip-countdown')).toBeInTheDocument();
    expect(screen.getByTestId('upcoming-bookings')).toBeInTheDocument();
    expect(screen.queryByTestId('local-clock')).toBeNull();

    rerender(<ChroniclePhasePanel {...baseProps} phase="go" />);
    expect(screen.getByTestId('local-clock')).toBeInTheDocument();
    expect(screen.queryByTestId('trip-countdown')).toBeNull();
    expect(screen.queryByTestId('upcoming-bookings')).toBeNull();

    // Nothing to show: no start date, nothing ahead.
    rerender(<ChroniclePhasePanel {...baseProps} transportation={[pastLeg]} lodging={[]} onOpenBooking={vi.fn()} />);
    expect(screen.queryByTestId('trip-countdown')).toBeNull();
    expect(screen.queryByTestId('upcoming-bookings')).toBeNull();
  });

  it('CTS-008: shows no bookings block when the Chronicle gave it no booking handler', () => {
    render(<ChroniclePhasePanel {...baseProps} transportation={[leg]} lodging={[stay]} />);
    expect(screen.queryByTestId('upcoming-bookings')).toBeNull();
  });
});
