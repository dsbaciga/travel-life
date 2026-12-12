import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TripItemComposerModal from '../TripItemComposerModal';

const mocks = vi.hoisted(() => ({
  createActivity: vi.fn(),
  createEntry: vi.fn(),
}));

vi.mock('../../../services/location.service', () => ({
  default: {
    getLocationsByTrip: vi.fn().mockResolvedValue([
      { id: 2, name: 'Colosseum', city: 'Rome', address: null, visitDurationMinutes: 45 },
      { id: 3, name: 'Trattoria Da Enzo', city: 'Rome', address: null, visitDurationMinutes: null },
    ]),
  },
}));
vi.mock('../../../services/activity.service', () => ({
  default: { createActivity: mocks.createActivity },
}));
vi.mock('../../../services/foodLog.service', () => ({
  foodLogService: { createEntry: mocks.createEntry },
}));
vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

const FUTURE_DAY = '2099-06-15';
const PAST_DAY = '2000-01-10';

function renderComposer(props: Partial<React.ComponentProps<typeof TripItemComposerModal>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <TripItemComposerModal
        isOpen
        onClose={vi.fn()}
        tripId={7}
        tripTimezone="Europe/Rome"
        dayKey={FUTURE_DAY}
        defaultCurrency="EUR"
        {...props}
      />
    </QueryClientProvider>
  );
}

const timeInput = () => screen.getByLabelText('Time') as HTMLInputElement;

describe('Composer: a time typed in the title', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createActivity.mockResolvedValue({});
    mocks.createEntry.mockResolvedValue({});
  });

  it('fills the time, shows it, and saves the title without the phrase', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Dinner at Sushi Dai at 8pm');
    expect(timeInput().value).toBe('20:00');
    expect(screen.getByText(/from your title, set as the time/)).toBeInTheDocument();
    // The title box keeps what was typed.
    expect(screen.getByLabelText(/Title/)).toHaveValue('Dinner at Sushi Dai at 8pm');

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    const input = mocks.createActivity.mock.calls[0][0];
    expect(input.name).toBe('Dinner at Sushi Dai');
    // 20:00 wall-clock in Rome in June (UTC+2).
    expect(input.startTime).toBe('2099-06-15T18:00:00.000Z');
    expect(input.endTime).toBeUndefined();
  });

  it('fills a range into both times', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Museum 10:30-12');
    expect(timeInput().value).toBe('10:30');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    expect(mocks.createActivity.mock.calls[0][0]).toMatchObject({
      name: 'Museum',
      startTime: '2099-06-15T08:30:00.000Z',
      endTime: '2099-06-15T10:00:00.000Z',
    });
  });

  it('leaves a time handed in by quick capture alone, even if the title still has a time', async () => {
    const user = userEvent.setup();
    renderComposer({ initialTitle: 'Tour 8:30', initialTime: '20:30' });
    // The capture already read 20:30; the title reader must not replace it with 08:30.
    expect(timeInput().value).toBe('20:30');
    expect(screen.queryByText(/from your title/)).toBeNull();
    expect(screen.getByLabelText(/Title/)).toHaveValue('Tour 8:30');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    const input = mocks.createActivity.mock.calls[0][0];
    // Saved title is untouched and the start is 20:30 in Rome (UTC+2 in June).
    expect(input.name).toBe('Tour 8:30');
    expect(input.startTime).toBe('2099-06-15T18:30:00.000Z');
  });

  it('puts the time back when the phrase is removed from the title', async () => {
    const user = userEvent.setup();
    renderComposer();
    const title = screen.getByLabelText(/Title/);
    await user.type(title, 'Tour 14:00');
    expect(timeInput().value).toBe('14:00');
    await user.clear(title);
    await user.type(title, 'Tour');
    expect(timeInput().value).toBe('10:00');
    expect(screen.queryByText(/from your title/)).toBeNull();
  });

  it('Undo keeps the phrase in the title and restores the time', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Tour 14:00');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(timeInput().value).toBe('10:00');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    expect(mocks.createActivity.mock.calls[0][0].name).toBe('Tour 14:00');
  });

  it('never overwrites a time the user typed', async () => {
    const user = userEvent.setup();
    renderComposer();
    fireEvent.change(timeInput(), { target: { value: '09:15' } });
    await user.type(screen.getByLabelText(/Title/), 'Dinner 8pm');
    expect(timeInput().value).toBe('09:15');
    expect(screen.queryByText(/from your title/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    expect(mocks.createActivity.mock.calls[0][0].name).toBe('Dinner 8pm');
  });

  it('leaves a title with a bare number alone', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Pier 39');
    expect(timeInput().value).toBe('10:00');
    expect(screen.queryByText(/from your title/)).toBeNull();
  });

  it('does nothing for an all-day activity', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.click(screen.getByLabelText('All day'));
    await user.type(screen.getByLabelText(/Title/), 'Market 9am');
    expect(screen.queryByText(/from your title/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    expect(mocks.createActivity.mock.calls[0][0].name).toBe('Market 9am');
  });
});

describe('Composer: a colon time with no am/pm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createActivity.mockResolvedValue({});
  });

  it('reads an evening word as PM', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Dinner at 8:30');
    expect(timeInput().value).toBe('20:30');
    expect(screen.queryByRole('button', { name: /Make it/ })).toBeNull();
  });

  it('offers a switch otherwise, which holds, strips the phrase and saves PM', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Tour 8:30');
    expect(timeInput().value).toBe('08:30');
    await user.click(screen.getByRole('button', { name: /Make it/ }));
    expect(timeInput().value).toBe('20:30');
    // The switch survives other edits that keep the phrase.
    await user.type(screen.getByLabelText(/Title/), ' downtown');
    expect(timeInput().value).toBe('20:30');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    expect(mocks.createActivity.mock.calls[0][0]).toMatchObject({
      name: 'Tour downtown',
      startTime: '2099-06-15T18:30:00.000Z',
    });
  });

  it('switches back, and resets when the phrase changes', async () => {
    const user = userEvent.setup();
    renderComposer();
    const title = screen.getByLabelText(/Title/);
    await user.type(title, 'Tour 8:30');
    await user.click(screen.getByRole('button', { name: /Make it/ }));
    await user.click(screen.getByRole('button', { name: /Make it/ }));
    expect(timeInput().value).toBe('08:30');
    await user.click(screen.getByRole('button', { name: /Make it/ }));
    expect(timeInput().value).toBe('20:30');
    await user.clear(title);
    await user.type(title, 'Tour 9:15');
    expect(timeInput().value).toBe('09:15');
  });

  it('moves a range together', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Show 7:30-9:30');
    await user.click(screen.getByRole('button', { name: /Make it/ }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    expect(mocks.createActivity.mock.calls[0][0]).toMatchObject({
      name: 'Show',
      startTime: '2099-06-15T17:30:00.000Z',
      endTime: '2099-06-15T19:30:00.000Z',
    });
  });

  it('offers no switch for 24-hour readings', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Dinner 20:30');
    expect(timeInput().value).toBe('20:30');
    expect(screen.queryByRole('button', { name: /Make it/ })).toBeNull();
  });
});

describe('Composer: suggested end time', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createActivity.mockResolvedValue({});
  });

  it('is offered from the place duration and not saved unless added', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Visit');
    expect(screen.queryByText(/Suggested end/)).toBeNull();
    await user.click(screen.getByLabelText('Place (optional)'));
    await user.click(await screen.findByRole('option', { name: /Colosseum/ }));
    expect(await screen.findByText(/Suggested end/)).toHaveTextContent('45 min');
    expect(screen.getByText(/Suggested end/)).toHaveTextContent('Not saved unless you add it');

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    expect(mocks.createActivity.mock.calls[0][0].endTime).toBeUndefined();
  });

  it('is saved once the user adds it', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Visit');
    await user.click(screen.getByLabelText('Place (optional)'));
    await user.click(await screen.findByRole('option', { name: /Colosseum/ }));
    await user.click(await screen.findByRole('button', { name: 'Add end time' }));
    expect(screen.queryByText(/Suggested end/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    // 10:45 in Rome in June (UTC+2).
    expect(mocks.createActivity.mock.calls[0][0].endTime).toBe('2099-06-15T08:45:00.000Z');
  });

  it('can be dismissed', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Visit');
    await user.click(screen.getByLabelText('Place (optional)'));
    await user.click(await screen.findByRole('option', { name: /Colosseum/ }));
    await user.click(await screen.findByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(/Suggested end/)).toBeNull();
  });

  it('is not offered when there is nothing to base it on', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Visit');
    expect(screen.queryByText(/Suggested end/)).toBeNull();
  });
});

describe('Composer: reservations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createActivity.mockResolvedValue({});
    mocks.createEntry.mockResolvedValue({});
  });

  it('offers a reservation for a meal on a future day, and switches to a dining activity', async () => {
    const user = userEvent.setup();
    renderComposer({ initialType: 'food', initialNotes: 'Window table' });
    await user.type(screen.getByLabelText(/Restaurant or cafe/), 'Sushi Dai 8pm');
    await user.click(screen.getByLabelText('Place (optional)'));
    await user.click(await screen.findByRole('option', { name: /Trattoria Da Enzo/ }));
    await user.click(screen.getByRole('button', { name: 'Save as a reservation' }));

    expect(screen.getByRole('button', { name: /Activity/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText(/Title/)).toHaveValue('Sushi Dai');
    expect(timeInput().value).toBe('20:00');
    expect(screen.getByLabelText('Day')).toHaveValue(FUTURE_DAY);
    // The booking's confirmation number is right there for a dining activity.
    expect(screen.getByLabelText('Confirmation number')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    expect(mocks.createActivity.mock.calls[0][0]).toMatchObject({
      name: 'Sushi Dai',
      category: 'Dining',
      locationId: 3,
      notes: 'Window table',
      startTime: '2099-06-15T18:00:00.000Z',
    });
    expect(mocks.createEntry).not.toHaveBeenCalled();
  });

  it('opens a captured meal with a time and no price as a dining activity at that time', async () => {
    const user = userEvent.setup();
    renderComposer({ initialType: 'food', initialTitle: 'dinner', initialTime: '20:30' });
    expect(timeInput().value).toBe('20:30');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    expect(mocks.createActivity.mock.calls[0][0]).toMatchObject({ name: 'dinner', category: 'Dining', startTime: '2099-06-15T18:30:00.000Z' });
  });

  it('keeps a captured meal with a price as a meal', () => {
    renderComposer({ initialType: 'food', initialTitle: 'ramen', initialTime: '20:30', initialCost: 12 });
    expect(screen.getByLabelText(/Restaurant or cafe/)).toHaveValue('ramen');
  });

  it('offers it for a future meal with no time and asks for the time', async () => {
    const user = userEvent.setup();
    renderComposer({ initialType: 'food' });
    await user.type(screen.getByLabelText(/Restaurant or cafe/), 'Trattoria');
    await user.click(screen.getByRole('button', { name: 'Save as a reservation' }));
    expect(screen.getByLabelText(/Title/)).toHaveValue('Trattoria');
    await waitFor(() => expect(timeInput()).toHaveFocus());
  });

  it('does not offer it for a past meal with no time, and logging still works', async () => {
    const user = userEvent.setup();
    renderComposer({ initialType: 'food', dayKey: PAST_DAY });
    await user.type(screen.getByLabelText(/Restaurant or cafe/), 'Trattoria');
    expect(screen.queryByRole('button', { name: 'Save as a reservation' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.createEntry).toHaveBeenCalledTimes(1));
    expect(mocks.createEntry.mock.calls[0][1]).toMatchObject({ restaurantName: 'Trattoria', date: PAST_DAY });
  });

  it('offers it for a past meal when a time is typed', async () => {
    const user = userEvent.setup();
    renderComposer({ initialType: 'food', dayKey: PAST_DAY });
    await user.type(screen.getByLabelText(/Restaurant or cafe/), 'Trattoria at 8pm');
    expect(screen.getByRole('button', { name: 'Save as a reservation' })).toBeInTheDocument();
  });
});

describe('Composer: confirmation number', () => {
  it('is in the main form for a transport and a stay', () => {
    const { unmount } = renderComposer({ initialType: 'transportation' });
    expect(screen.getByLabelText('Confirmation number')).toBeVisible();
    unmount();
    renderComposer({ initialType: 'lodging' });
    expect(screen.getByLabelText('Confirmation number')).toBeVisible();
  });

  it('stays under More details for a plain activity', () => {
    renderComposer();
    expect(screen.queryByLabelText('Confirmation number')).toBeNull();
  });
});
