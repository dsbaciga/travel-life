/**
 * ChronicleEssentialsView Tests
 *
 * Test cases:
 * - CEV-001: Shows the six sections in order, with a jump list
 * - CEV-002: Lists every checklist and item, and toggling an item calls the handler
 * - CEV-003: A section in the URL scrolls to and focuses that section's heading
 * - CEV-004: A jump link reports the section, and works again for the section already open
 * - CEV-005: Passes the trip to each manager
 * - CEV-007: A section scrolls to its top edge, leaving room for the app bar and the trip's floating header
 * - CEV-006: A hidden heading keeps its size when it gains or loses focus, so the page does not jump
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ChronicleEssentialsView from '../ChronicleEssentialsView';
import type { Trip } from '../../../../types/trip';
import type { Checklist } from '../../../../types/checklist';

vi.mock('../../../DeadlinesManager', () => ({
  default: ({ tripId }: { tripId: number }) => <div>Deadlines manager {tripId}</div>,
}));
vi.mock('../../../SavedLinksManager', () => ({ default: () => <div>Links manager</div> }));
vi.mock('../../../CompanionManager', () => ({ default: () => <div>Companions manager</div> }));
vi.mock('../../../EmergencyCard', () => ({ default: () => <div>Emergency card</div> }));
vi.mock('../../../LocalNormsCard', () => ({
  default: ({ countryCode }: { countryCode?: string | null }) => <div>Local norms card {countryCode}</div>,
}));

const trip = { id: 10, title: 'Japan', timezone: 'Asia/Tokyo', countryCode: 'JP' } as unknown as Trip;

const checklist = (id: number, name: string, items: Array<[number, string, boolean]>): Checklist =>
  ({
    id,
    name,
    items: items.map(([itemId, itemName, isChecked]) => ({ id: itemId, name: itemName, isChecked })),
    stats: { checked: items.filter((i) => i[2]).length, total: items.length, percentage: 0 },
  }) as unknown as Checklist;

const checklists = [
  checklist(1, 'Packing', [
    [11, 'Passport', true],
    [12, 'Adapter', false],
    [13, 'Rain jacket', false],
    [14, 'Socks', false],
    [15, 'Charger', false],
    [16, 'Sunscreen', false],
  ]),
  checklist(2, 'Before leaving', [[21, 'Lock the door', false]]),
];

function setup(props: { section?: Parameters<typeof ChronicleEssentialsView>[0]['section'] } = {}) {
  const onToggle = vi.fn().mockResolvedValue(undefined);
  const onSectionChange = vi.fn();
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const utils = render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <ChronicleEssentialsView
          trip={trip}
          locations={[]}
          checklists={checklists}
          onToggleChecklistItem={onToggle}
          section={props.section ?? null}
          onSectionChange={onSectionChange}
        />
      </QueryClientProvider>
    </MemoryRouter>
  );
  return { ...utils, onToggle, onSectionChange, scroll };
}

describe('ChronicleEssentialsView', () => {
  it('CEV-001: shows the six sections in order, with a jump list', async () => {
    setup();
    await screen.findByText('Emergency card');
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['Checklists', 'Deadlines', 'Links', 'Companions', 'Emergency', 'Local norms']);
    const jump = screen.getByRole('navigation', { name: 'Essentials sections' });
    expect(within(jump).getAllByRole('button').map((b) => b.textContent)).toEqual(headings);
  });

  it('CEV-002: lists every checklist and item, and toggling an item calls the handler', async () => {
    const user = userEvent.setup();
    const { onToggle } = setup();
    // More than the side panel's five items of one list, and the second list too.
    expect(screen.getByRole('checkbox', { name: 'Sunscreen' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Lock the door' })).toBeInTheDocument();
    expect(screen.getByText('1 of 6')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Adapter' }));
    expect(onToggle).toHaveBeenCalledWith(1, 12, true);
    expect(screen.getByRole('link', { name: 'Manage checklists' })).toHaveAttribute('href', '/checklists');
  });

  it('CEV-003: a section in the URL scrolls to and focuses that section heading', async () => {
    const { scroll } = setup({ section: 'emergency' });
    const heading = screen.getByRole('heading', { name: 'Emergency' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(scroll).toHaveBeenCalled();
  });

  it('CEV-004: a jump link reports the section, and scrolls again for the one already open', async () => {
    const user = userEvent.setup();
    const { onSectionChange, scroll } = setup({ section: 'links' });
    const jump = screen.getByRole('navigation', { name: 'Essentials sections' });
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Links' })).toHaveFocus());
    scroll.mockClear();
    await user.click(within(jump).getByRole('button', { name: 'Local norms' }));
    expect(onSectionChange).toHaveBeenCalledWith('local-norms');
    // The section did not change (the URL is owned by the parent), but a click still scrolls.
    await user.click(within(jump).getByRole('button', { name: 'Links' }));
    expect(onSectionChange).toHaveBeenLastCalledWith('links');
    await waitFor(() => expect(scroll).toHaveBeenCalled());
  });

  it('CEV-005: passes the trip to each manager', async () => {
    setup();
    expect(await screen.findByText('Deadlines manager 10')).toBeInTheDocument();
    expect(screen.getByText('Local norms card JP')).toBeInTheDocument();
  });

  it('CEV-007: scrolls the section itself, clear of the app bar and the floating trip header', () => {
    const { scroll } = setup({ section: 'links' });
    const region = screen.getByRole('region', { name: 'Links' });
    // The scroll margin only counts on the element that is scrolled to.
    expect(scroll.mock.contexts[0]).toBe(region);
    expect(region.className).toContain('scroll-mt-[calc(6rem+var(--trip-floating-header-h,0px))]');
  });

  it('CEV-006: does not resize a hidden heading on focus', async () => {
    // Showing it only while focused moved the page as the next press took focus away, so the press missed.
    setup({ section: 'links' });
    const heading = screen.getByRole('heading', { name: 'Links' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(heading).toHaveClass('sr-only');
    expect(heading.className).not.toMatch(/focus(-visible|-within)?:/);
  });
});
