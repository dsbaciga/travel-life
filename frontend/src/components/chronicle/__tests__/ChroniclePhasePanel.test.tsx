import { friendlyZoneLabel } from '../chronicleOptions';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChroniclePhasePanel, { type ChroniclePhasePanelProps } from '../ChroniclePhasePanel';
import type { ChronicleBlock } from '../../../utils/dayChronicle';
import type { BookingDeadline } from '../../../types/bookingDeadline';
import type { SavedLink } from '../../../types/savedLink';

function unscheduled(
  entityType: ChronicleBlock['entityType'],
  id: number,
  title: string,
  extra: Partial<ChronicleBlock> = {}
): ChronicleBlock {
  return {
    key: entityType === 'lodging' ? `lodging-${id}-check-in` : `${entityType}-${id}`,
    number: 0,
    entityType,
    entityId: id,
    lens: 'activity',
    title,
    subtitle: null,
    notes: null,
    time: null,
    timezone: 'UTC',
    allDay: true,
    cost: null,
    currency: null,
    rating: null,
    photoCount: 0,
    confirmationNumber: null,
    point: null,
    endPoint: null,
    unscheduled: true,
    ...extra,
  };
}

const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

const deadline = (id: number, dueAt: string, title: string | null = null): BookingDeadline => ({
  id,
  tripId: 10,
  entityType: null,
  entityId: null,
  title,
  kind: 'cancellation',
  dueAt,
  note: null,
  dismissedAt: null,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
});

function setup(overrides: Partial<ChroniclePhasePanelProps> = {}) {
  const props: ChroniclePhasePanelProps = {
    phase: 'plan',
    tripTimezone: 'UTC',
    activeDayIndex: 1,
    unscheduled: [],
    savedLinks: [],
    deadlines: [],
    totalPhotosCount: 4,
    journalCount: 2,
    inspectedKey: null,
    inlineInspectKey: null,
    renderInspector: (block) => <div>Inspector for {block.title}</div>,
    onInspect: vi.fn(),
    onSchedule: vi.fn(),
    days: ['2027-03-01', '2027-03-02', '2027-03-03'],
    getDayLabel: (day) => `Day ${Number(day.slice(-2))}`,
    onScheduleOnDay: vi.fn(),
    onAddNoDay: vi.fn(),
    noDayOpen: false,
    onNoDayOpenChange: vi.fn(),
    onUseSavedLink: vi.fn(),
    onImportBooking: vi.fn(),
    canImportBooking: true,
    onOpenView: vi.fn(),
    onShare: vi.fn(),
    ...overrides,
  };
  render(<ChroniclePhasePanel {...props} />);
  return props;
}

describe('Triage tray', () => {
  it('lists unscheduled activities, transport and custom items, not just the first few', () => {
    const items = [
      unscheduled('activity', 1, 'Hike'),
      unscheduled('transportation', 2, 'Tokyo → Kyoto'),
      unscheduled('custom', 4, 'Spa'),
      ...Array.from({ length: 8 }, (_, i) => unscheduled('activity', 10 + i, `Extra ${i}`)),
    ];
    setup({ unscheduled: items });
    expect(within(screen.getByTestId('triage-items')).getAllByRole('button', { name: /^Open / })).toHaveLength(11);
    expect(screen.getByText('Custom')).toBeInTheDocument();
  });

  it('shows every saved link too', () => {
    const links = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, title: `Link ${i}`, url: 'https://x.test' }) as SavedLink);
    setup({ savedLinks: links });
    expect(screen.getAllByText('Saved link')).toHaveLength(6);
  });

  it('opens an item in the Inspector and schedules it on the day shown', async () => {
    const user = userEvent.setup();
    const block = unscheduled('custom', 4, 'Spa');
    const props = setup({ unscheduled: [block] });
    await user.click(screen.getByRole('button', { name: 'Open Spa' }));
    expect(props.onInspect).toHaveBeenCalledWith(block);
    await user.click(screen.getByRole('button', { name: 'Schedule Spa on Day 2' }));
    expect(props.onSchedule).toHaveBeenCalledWith(block);
  });

  it('shows the Inspector inline under the open item', () => {
    const block = unscheduled('custom', 4, 'Spa');
    setup({ unscheduled: [block], inlineInspectKey: block.key });
    expect(screen.getByText('Inspector for Spa')).toBeInTheDocument();
  });

  it('says what happens to transport that is scheduled with one click', () => {
    setup({ unscheduled: [unscheduled('transportation', 2, 'Tokyo → Kyoto')] });
    expect(screen.getByText(/set its time in Details/)).toBeInTheDocument();
  });

  it('keeps the empty state and the booking import', async () => {
    const user = userEvent.setup();
    const props = setup();
    expect(screen.getByText(/Nothing with no day yet/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Import booking' }));
    expect(props.onImportBooking).toHaveBeenCalled();
  });

  it('lists upcoming booking deadlines and links to the Deadlines tab', async () => {
    const user = userEvent.setup();
    const props = setup({
      deadlines: [
        deadline(1, future(9), 'Cancel the Kyoto ryokan'),
        deadline(2, future(3)),
        deadline(3, new Date(Date.now() - 86_400_000).toISOString(), 'Already passed'),
      ],
    });
    const list = within(screen.getByTestId('chronicle-deadlines'));
    const rows = list.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Free cancellation ends');
    expect(rows[1]).toHaveTextContent('Cancel the Kyoto ryokan');
    expect(list.queryByText('Already passed')).toBeNull();
    await user.click(list.getByRole('button', { name: 'All deadlines' }));
    expect(props.onOpenView).toHaveBeenCalledWith('deadlines');
  });
});

describe('Triage tray: any day, and adding with no day', () => {
  it('puts an item on a day chosen from the trip days', async () => {
    const user = userEvent.setup();
    const block = unscheduled('activity', 1, 'Hike');
    const props = setup({ unscheduled: [block] });
    expect(screen.queryByRole('combobox')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Choose another day for Hike' }));
    const put = screen.getByRole('button', { name: 'Put Hike on the chosen day' });
    expect(put).toBeDisabled();
    await user.selectOptions(screen.getByLabelText('Day for Hike'), '2027-03-03');
    await user.click(put);
    expect(props.onScheduleOnDay).toHaveBeenCalledWith(block, '2027-03-03');
  });

  it('offers no day choice for a trip with no days', () => {
    setup({ unscheduled: [unscheduled('activity', 1, 'Hike')], days: [] });
    expect(screen.queryByRole('button', { name: /Choose another day/ })).toBeNull();
  });

  it('opens the composer with no day chosen, also when the tray is empty', async () => {
    const user = userEvent.setup();
    const props = setup();
    await user.click(screen.getByRole('button', { name: 'Add item with no day' }));
    expect(props.onAddNoDay).toHaveBeenCalled();
  });

  it('shows the type, category and place of a row', () => {
    setup({
      unscheduled: [
        unscheduled('activity', 1, 'Hike', {
          raw: { name: 'Hike', notes: null, cost: null, currency: null, start: null, category: 'Outdoors' },
          place: { id: 3, name: 'Mount Takao', city: 'Tokyo' },
        }),
      ],
    });
    expect(screen.getByText(/Activity · Outdoors/)).toBeInTheDocument();
    expect(screen.getByTestId('chronicle-place-chip')).toHaveTextContent('Mount Takao');
  });
});

describe.each(['go', 'relive'] as const)('No day yet disclosure in the %s phase', (phase) => {
  it('is left out when nothing has no day', () => {
    setup({ phase });
    expect(screen.queryByTestId('no-day-disclosure')).toBeNull();
    expect(screen.queryByText('Triage tray')).toBeNull();
  });

  it('shows the count, collapsed, and asks to open', async () => {
    const user = userEvent.setup();
    const props = setup({
      phase,
      unscheduled: [unscheduled('activity', 1, 'Hike'), unscheduled('custom', 2, 'Spa')],
    });
    const toggle = screen.getByRole('button', { name: 'No day yet (2)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('triage-items')).toBeNull();
    await user.click(toggle);
    expect(props.onNoDayOpenChange).toHaveBeenCalledWith(true);
  });

  it('lists the items and schedules them once open', async () => {
    const user = userEvent.setup();
    const block = unscheduled('activity', 1, 'Hike');
    const props = setup({ phase, unscheduled: [block], noDayOpen: true });
    expect(screen.getByRole('button', { name: 'No day yet (1)' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(screen.getByTestId('triage-items')).getByRole('button', { name: 'Open Hike' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Schedule Hike on Day 2' }));
    expect(props.onSchedule).toHaveBeenCalledWith(block);
    await user.click(screen.getByRole('button', { name: 'Add item with no day' }));
    expect(props.onAddNoDay).toHaveBeenCalled();
  });
});

describe('Booking deadlines by phase', () => {
  it('has its own card above the Triage tray in Plan', () => {
    setup({ deadlines: [deadline(1, future(20))] });
    const card = screen.getByTestId('chronicle-deadlines');
    const tray = screen.getByText('Triage tray');
    expect(card.compareDocumentPosition(tray) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText('Booking deadlines')).toHaveLength(1);
  });

  it('shows in Go only what is due within two days', () => {
    setup({ phase: 'go', deadlines: [deadline(1, future(1), 'Check in online'), deadline(2, future(5), 'Later')] });
    const list = within(screen.getByTestId('chronicle-deadlines'));
    expect(list.getByText('Check in online')).toBeInTheDocument();
    expect(list.queryByText('Later')).toBeNull();
  });

  it('takes no space in Go when nothing is due soon', () => {
    setup({ phase: 'go', deadlines: [deadline(1, future(5))] });
    expect(screen.queryByTestId('chronicle-deadlines')).toBeNull();
  });
});

describe('Pocket reference', () => {
  it('shows the trip zone, upcoming deadlines and the emergency and local norms links', async () => {
    const user = userEvent.setup();
    const props = setup({ phase: 'go', deadlines: [deadline(1, future(1))], tripTimezone: 'Asia/Tokyo' });
    expect(screen.getByText('Pocket reference')).toBeInTheDocument();
    expect(screen.getByText(friendlyZoneLabel('Asia/Tokyo'))).toBeInTheDocument();
    expect(within(screen.getByTestId('chronicle-deadlines')).getAllByRole('listitem')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Emergency card' }));
    await user.click(screen.getByRole('button', { name: 'Local norms and tips' }));
    await user.click(screen.getByRole('button', { name: 'All deadlines' }));
    expect(props.onOpenView).toHaveBeenNthCalledWith(1, 'emergency');
    expect(props.onOpenView).toHaveBeenNthCalledWith(2, 'local-norms');
    expect(props.onOpenView).toHaveBeenNthCalledWith(3, 'deadlines');
  });
});

describe('Trip memories', () => {
  it('counts photos and journal entries and opens sharing', async () => {
    const user = userEvent.setup();
    const props = setup({ phase: 'relive' });
    expect(screen.getByText('Trip memories')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Share trip' }));
    expect(props.onShare).toHaveBeenCalled();
  });

  it('uses the singular for a count of one', () => {
    setup({ phase: 'relive', totalPhotosCount: 1, journalCount: 1 });
    expect(screen.getByText(/photo ·/)).toBeInTheDocument();
    expect(screen.getByText(/journal entry$/)).toBeInTheDocument();
    expect(screen.queryByText(/journal entries/)).toBeNull();
  });

  it('uses the plural otherwise', () => {
    setup({ phase: 'relive', totalPhotosCount: 16, journalCount: 0 });
    expect(screen.getByText(/photos ·/)).toBeInTheDocument();
    expect(screen.getByText(/journal entries$/)).toBeInTheDocument();
  });
});
