import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TripItemComposerModal from '../TripItemComposerModal';

const mocks = vi.hoisted(() => ({
  createActivity: vi.fn(),
  createLodging: vi.fn(),
  createCustomItem: vi.fn(),
  createTransportation: vi.fn(),
  createLocation: vi.fn(),
  createDeadline: vi.fn(),
  legs: [] as unknown[],
  stays: [] as unknown[],
}));

vi.mock('../../../services/location.service', () => ({
  default: {
    getLocationsByTrip: vi.fn().mockResolvedValue([
      { id: 2, name: 'Colosseum', city: 'Rome', address: null },
      { id: 3, name: 'Trattoria Da Enzo', city: 'Rome', address: null },
    ]),
    createLocation: (...args: unknown[]) => mocks.createLocation(...args),
  },
}));
vi.mock('../../../services/activity.service', () => ({
  default: { createActivity: mocks.createActivity },
}));
vi.mock('../../../services/lodging.service', () => ({
  default: {
    createLodging: mocks.createLodging,
    getLodgingByTrip: () => Promise.resolve(mocks.stays),
  },
}));
vi.mock('../../../services/transportation.service', () => ({
  default: {
    createTransportation: mocks.createTransportation,
    getTransportationByTrip: () => Promise.resolve(mocks.legs),
  },
}));
vi.mock('../../../services/customItem.service', () => ({
  default: {
    createCustomItem: mocks.createCustomItem,
    getTypes: vi.fn().mockResolvedValue([{ id: 2, name: 'Experience' }]),
  },
}));
vi.mock('../../../services/foodLog.service', () => ({ foodLogService: { createEntry: vi.fn() } }));
vi.mock('../../../services/expense.service', () => ({ expenseService: { createExpense: vi.fn() } }));
vi.mock('../../../services/journalEntry.service', () => ({ default: { createJournalEntry: vi.fn() } }));
vi.mock('../../../services/bookingDeadline.service', () => ({
  default: {
    getDeadlinesByTrip: vi.fn().mockResolvedValue([]),
    createDeadline: (...args: unknown[]) => mocks.createDeadline(...args),
    updateDeadline: vi.fn(),
    deleteDeadline: vi.fn(),
  },
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

function renderComposer(
  props: Partial<React.ComponentProps<typeof TripItemComposerModal>> = {},
  seed: { legs?: unknown[]; stays?: unknown[] } = {}
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // A page that already loaded the trip has these cached; without them the dialog fetches them.
  if (seed.legs) client.setQueryData(['transportation', 7], seed.legs);
  if (seed.stays) client.setQueryData(['lodging', 7], seed.stays);
  return render(
    <QueryClientProvider client={client}>
      <TripItemComposerModal
        isOpen
        onClose={vi.fn()}
        tripId={7}
        tripTimezone="Europe/Rome"
        dayKey="2026-12-20"
        defaultCurrency="EUR"
        {...props}
      />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.legs = [];
  mocks.stays = [];
  mocks.createActivity.mockResolvedValue({ id: 55, timezone: 'Europe/Rome' });
  mocks.createLodging.mockResolvedValue({ id: 56, timezone: 'Europe/Rome' });
  mocks.createCustomItem.mockResolvedValue({});
  mocks.createTransportation.mockResolvedValue({ id: 57, startTimezone: 'Europe/Rome' });
  mocks.createLocation.mockResolvedValue({ id: 99, name: 'Cooking class' });
  mocks.createDeadline.mockResolvedValue({});
});

const save = () => userEvent.click(screen.getByRole('button', { name: 'Save' }));

// The leg before: lands at the Colosseum at 10:00 Rome time on the given UTC day.
const arrivingLeg = (arrivalTime: string, extra: Record<string, unknown> = {}) => ({
  id: 1,
  toLocationId: 2,
  toLocationName: 'Colosseum',
  arrivalTime,
  endTimezone: null,
  ...extra,
});

describe('Composer: chaining a new transport leg', () => {
  it('starts from where the last leg landed and departs after the layover on the same day', async () => {
    renderComposer({ initialType: 'transportation' }, { legs: [arrivingLeg('2026-12-20T09:00:00.000Z')] });
    expect(screen.getByLabelText(/From \(origin/)).toHaveValue('Colosseum');
    // Landed 10:00 in Rome, plus the two-hour layover.
    expect(screen.getByLabelText('Departure time')).toHaveValue('12:00');
    await save();
    await waitFor(() => expect(mocks.createTransportation).toHaveBeenCalledTimes(1));
    expect(mocks.createTransportation.mock.calls[0][0]).toMatchObject({
      fromLocationId: 2,
      fromLocationName: 'Colosseum',
      departureTime: '2026-12-20T11:00:00.000Z',
    });
  });

  it('still fills the from-place when the connection is on an earlier day, but keeps the day and time picked', async () => {
    renderComposer({ initialType: 'transportation' }, { legs: [arrivingLeg('2026-12-18T09:00:00.000Z')] });
    expect(screen.getByLabelText(/From \(origin/)).toHaveValue('Colosseum');
    expect(screen.getByLabelText('Departure day')).toHaveValue('2026-12-20');
    expect(screen.getByLabelText('Departure time')).toHaveValue('10:00');
  });

  it('ignores a leg that arrives after the day it is adding to', async () => {
    renderComposer({ initialType: 'transportation' }, { legs: [arrivingLeg('2026-12-22T09:00:00.000Z')] });
    expect(screen.getByLabelText(/From \(origin/)).toHaveValue('');
    expect(screen.getByLabelText('Departure time')).toHaveValue('10:00');
  });

  it('fills in when the trip legs arrive after the dialog opened', async () => {
    mocks.legs = [arrivingLeg('2026-12-20T09:00:00.000Z')];
    renderComposer({ initialType: 'transportation' });
    await waitFor(() => expect(screen.getByLabelText(/From \(origin/)).toHaveValue('Colosseum'));
    expect(screen.getByLabelText('Departure time')).toHaveValue('12:00');
  });

  it('lets every pre-filled value be replaced', async () => {
    const user = userEvent.setup();
    renderComposer({ initialType: 'transportation' }, { legs: [arrivingLeg('2026-12-20T09:00:00.000Z')] });
    await user.clear(screen.getByLabelText(/From \(origin/));
    await user.type(screen.getByLabelText(/From \(origin/), 'Roma Termini');
    fireEvent.change(screen.getByLabelText('Departure time'), { target: { value: '08:15' } });
    await save();
    await waitFor(() => expect(mocks.createTransportation).toHaveBeenCalledTimes(1));
    expect(mocks.createTransportation.mock.calls[0][0]).toMatchObject({
      fromLocationName: 'Roma Termini',
      departureTime: '2026-12-20T07:15:00.000Z',
    });
  });

  it('does not count the pre-filled values as unsaved work', async () => {
    const onDirtyChange = vi.fn();
    renderComposer(
      { initialType: 'transportation', onDirtyChange },
      { legs: [arrivingLeg('2026-12-20T09:00:00.000Z')] }
    );
    await waitFor(() => expect(screen.getByLabelText(/From \(origin/)).toHaveValue('Colosseum'));
    expect(onDirtyChange).not.toHaveBeenCalledWith(true);
  });

  it('leaves an activity alone', async () => {
    renderComposer({ initialType: 'activity' }, { legs: [arrivingLeg('2026-12-20T09:00:00.000Z')] });
    expect(screen.getByLabelText(/Title/)).toHaveValue('');
    expect(screen.getByLabelText('Time')).toHaveValue('10:00');
  });
});

describe('Composer: chaining a new stay', () => {
  it('checks in when the last stay checked out, out the next day at 11:00, in the same zone', async () => {
    const stay = { id: 9, checkOutDate: '2026-12-20T02:00:00.000Z', timezone: 'Asia/Tokyo' };
    renderComposer({ initialType: 'lodging' }, { stays: [stay] });
    // 02:00Z is 11:00 in Tokyo.
    expect(screen.getByLabelText('Check-in time')).toHaveValue('11:00');
    expect(screen.getByLabelText('Check-out day')).toHaveValue('2026-12-21');
    expect(screen.getByLabelText('Check-out time')).toHaveValue('11:00');
    await userEvent.type(screen.getByLabelText(/Property name/), 'Hotel Kyoto');
    await save();
    await waitFor(() => expect(mocks.createLodging).toHaveBeenCalledTimes(1));
    expect(mocks.createLodging.mock.calls[0][0]).toMatchObject({
      timezone: 'Asia/Tokyo',
      checkInDate: '2026-12-20T02:00:00.000Z',
      checkOutDate: '2026-12-21T02:00:00.000Z',
    });
  });

  it('keeps the day and time picked when the last stay checked out on an earlier day, but keeps its zone', async () => {
    const stay = { id: 9, checkOutDate: '2026-12-18T10:00:00.000Z', timezone: null };
    renderComposer({ initialType: 'lodging', dayKey: '2026-12-20' }, { stays: [stay] });
    expect(screen.getByLabelText('Check-in day')).toHaveValue('2026-12-20');
    expect(screen.getByLabelText('Check-in time')).toHaveValue('10:00');
  });

  it('ignores a stay that checks out after the day it is adding to', async () => {
    const stay = { id: 9, checkOutDate: '2026-12-23T10:00:00.000Z', timezone: 'Asia/Tokyo' };
    renderComposer({ initialType: 'lodging' }, { stays: [stay] });
    expect(screen.getByLabelText('Check-in time')).toHaveValue('10:00');
    expect(screen.getByLabelText('Check-out day')).toHaveValue('2026-12-21');
  });
});

describe('Composer: switching type drops the other type chain prefill', () => {
  const leg = arrivingLeg('2026-12-20T09:00:00.000Z');
  const stay = { id: 9, checkOutDate: '2026-12-20T02:00:00.000Z', timezone: 'Asia/Tokyo' };

  it('Transport to Stay: the leg place and time do not leak, the stay chain applies instead', async () => {
    const user = userEvent.setup();
    renderComposer({ initialType: 'transportation' }, { legs: [leg], stays: [stay] });
    expect(screen.getByLabelText(/From \(origin/)).toHaveValue('Colosseum');
    expect(screen.getByLabelText('Departure time')).toHaveValue('12:00');

    await user.click(screen.getByRole('button', { name: 'Stay' }));
    await waitFor(() => expect(screen.getByLabelText('Check-in time')).toHaveValue('11:00'));
    expect(screen.getByLabelText(/Property name/)).toHaveValue('');
    expect(screen.getByLabelText('Check-out day')).toHaveValue('2026-12-21');
    expect(screen.getByLabelText('Check-out time')).toHaveValue('11:00');
  });

  it('Stay to Transport: the stay check-in time and zone do not leak, the leg chain applies instead', async () => {
    const user = userEvent.setup();
    renderComposer({ initialType: 'lodging' }, { legs: [leg], stays: [stay] });
    expect(screen.getByLabelText('Check-in time')).toHaveValue('11:00');

    await user.click(screen.getByRole('button', { name: 'Transport' }));
    await waitFor(() => expect(screen.getByLabelText(/From \(origin/)).toHaveValue('Colosseum'));
    // The leg landed 10:00 in Rome; with the layover that is 12:00 in the trip zone, not Tokyo time.
    expect(screen.getByLabelText('Departure time')).toHaveValue('12:00');
  });

  it('keeps what the user typed or picked across a type switch', async () => {
    const user = userEvent.setup();
    renderComposer({ initialType: 'transportation' }, { legs: [leg], stays: [stay] });
    await user.clear(screen.getByLabelText(/From \(origin/));
    await user.type(screen.getByLabelText(/From \(origin/), 'Roma Termini');
    fireEvent.change(screen.getByLabelText('Departure time'), { target: { value: '08:15' } });

    await user.click(screen.getByRole('button', { name: 'Stay' }));
    expect(screen.getByLabelText(/Property name/)).toHaveValue('Roma Termini');
    expect(screen.getByLabelText('Check-in time')).toHaveValue('08:15');
  });
});

describe('Composer: All day', () => {
  it('saves a ticked activity at midnight with allDay true and no end time', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Free day');
    await user.click(screen.getByRole('checkbox', { name: 'All day' }));
    expect(screen.getByLabelText('Time')).toBeDisabled();
    await save();
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    const input = mocks.createActivity.mock.calls[0][0];
    // Midnight in Rome (UTC+1) on the 20th.
    expect(input).toMatchObject({ allDay: true, startTime: '2026-12-19T23:00:00.000Z' });
    expect(input.endTime).toBeUndefined();
  });

  it('saves an unticked activity as timed', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Walk');
    await save();
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    expect(mocks.createActivity.mock.calls[0][0]).toMatchObject({
      allDay: false,
      startTime: '2026-12-20T09:00:00.000Z',
    });
  });

  it('saves a ticked custom item at midnight with allDay true', async () => {
    const user = userEvent.setup();
    renderComposer({ initialType: 'custom' });
    await user.type(screen.getByLabelText(/Title/), 'Festival');
    await user.click(screen.getByRole('checkbox', { name: 'All day' }));
    await save();
    await waitFor(() => expect(mocks.createCustomItem).toHaveBeenCalledTimes(1));
    expect(mocks.createCustomItem.mock.calls[0][0]).toMatchObject({
      allDay: true,
      startTime: '2026-12-19T23:00:00.000Z',
    });
  });
});

describe('Composer: booking deadlines', () => {
  it('sends a deadline typed into a new activity once the activity is saved', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Cooking class');
    await user.click(screen.getByRole('button', { name: '+ Add deadline' }));
    fireEvent.change(screen.getByLabelText('Due'), { target: { value: '2026-12-15T09:00' } });
    await user.click(screen.getByRole('button', { name: 'Add deadline' }));
    await save();
    await waitFor(() => expect(mocks.createDeadline).toHaveBeenCalledTimes(1));
    expect(mocks.createDeadline).toHaveBeenCalledWith(7, {
      entityType: 'activity',
      entityId: 55,
      kind: 'cancellation',
      // 09:00 on the 15th in Rome.
      dueAt: '2026-12-15T08:00:00.000Z',
      note: null,
    });
  });

  it('is on transport and stays, and not on a custom item', async () => {
    const view = renderComposer({ initialType: 'transportation' });
    expect(screen.getByRole('button', { name: '+ Add deadline' })).toBeInTheDocument();
    view.unmount();
    const stay = renderComposer({ initialType: 'lodging' });
    expect(screen.getByRole('button', { name: '+ Add deadline' })).toBeInTheDocument();
    stay.unmount();
    renderComposer({ initialType: 'custom' });
    expect(screen.queryByRole('button', { name: '+ Add deadline' })).toBeNull();
  });
});

describe('Composer: also create a place', () => {
  it('creates a place named like the activity and links it', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Cooking class');
    await user.click(screen.getByRole('checkbox', { name: /Add and link a place/ }));
    await save();
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    expect(mocks.createLocation).toHaveBeenCalledWith(expect.objectContaining({ tripId: 7, name: 'Cooking class' }));
    expect(mocks.createActivity.mock.calls[0][0]).toMatchObject({ locationId: 99 });
  });

  it('is offered for a stay and not for a meal or transport', async () => {
    const stay = renderComposer({ initialType: 'lodging' });
    expect(screen.getByRole('checkbox', { name: /Add and link a place/ })).toBeInTheDocument();
    stay.unmount();
    renderComposer({ initialType: 'transportation' });
    expect(screen.queryByRole('checkbox', { name: /Add and link a place/ })).toBeNull();
  });

  it('is not offered once a place is picked, and a picked place wins', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Cooking class');
    await user.click(screen.getByLabelText('Place (optional)'));
    await user.click(await screen.findByRole('option', { name: /Colosseum/ }));
    expect(screen.queryByRole('checkbox', { name: /Add and link a place/ })).toBeNull();
    await save();
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    expect(mocks.createLocation).not.toHaveBeenCalled();
    expect(mocks.createActivity.mock.calls[0][0]).toMatchObject({ locationId: 2 });
  });
});

describe('Composer: Markdown notes and item types', () => {
  it('uses the Markdown editor for notes', () => {
    renderComposer();
    expect(screen.getByRole('button', { name: 'Preview' })).toBeInTheDocument();
    expect(screen.getByLabelText('Notes (optional)')).toBeInTheDocument();
  });

  it('opens the item type manager from a custom item', async () => {
    const user = userEvent.setup();
    renderComposer({ initialType: 'custom' });
    await user.click(screen.getByRole('button', { name: 'Manage item types' }));
    expect(await screen.findByRole('heading', { name: 'Manage item types' })).toBeInTheDocument();
  });
});

describe('Composer: places picked for transport', () => {
  it('fills blank From and To names from the places and sends both ends', async () => {
    const user = userEvent.setup();
    renderComposer({ initialType: 'transportation', initialTransportType: 'car' }, { legs: [] });
    await user.click(screen.getByLabelText('From place (optional)'));
    await user.click(await screen.findByRole('option', { name: /Colosseum/ }));
    await user.click(screen.getByLabelText('To place (optional)'));
    await user.click(await screen.findByRole('option', { name: /Colosseum/ }));
    expect(screen.getByLabelText(/From \(origin/)).toHaveValue('Colosseum');
    expect(screen.getByLabelText(/^To \(destination/)).toHaveValue('Colosseum');
    await save();
    await waitFor(() => expect(mocks.createTransportation).toHaveBeenCalledTimes(1));
    expect(mocks.createTransportation.mock.calls[0][0]).toMatchObject({
      type: 'car',
      fromLocationId: 2,
      toLocationId: 2,
      fromLocationName: 'Colosseum',
      toLocationName: 'Colosseum',
    });
  });

  it('drops text typed in a picker after "Save & Add Another"', async () => {
    const user = userEvent.setup();
    renderComposer({ initialType: 'transportation' }, { legs: [] });
    await user.type(screen.getByLabelText(/From \(origin/), 'Rome');
    await user.type(screen.getByLabelText('To place (optional)'), 'Nowhere');
    await user.click(screen.getByRole('button', { name: /Save & Add Another/i }));
    await waitFor(() => expect(mocks.createTransportation).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByLabelText('To place (optional)')).toHaveValue(''));
  });
});
