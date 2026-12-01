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
    expect(within(root).getByText('Confirmation: ABC123')).toBeInTheDocument();
    expect(within(root).getByText('Nothing planned.')).toBeInTheDocument();
    expect(within(root).getByText('Not scheduled yet')).toBeInTheDocument();
    expect(within(root).getByText(/Hike/)).toBeInTheDocument();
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
    expect(screen.queryByText('Not scheduled yet')).not.toBeInTheDocument();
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
    await user.click(screen.getByRole('menuitem', { name: 'This day (Day 3)' }));
    expect(onPrint).toHaveBeenLastCalledWith('day');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Print' }));
    await user.click(screen.getByRole('menuitem', { name: 'Whole trip' }));
    expect(onPrint).toHaveBeenLastCalledWith('trip');
  });
});
