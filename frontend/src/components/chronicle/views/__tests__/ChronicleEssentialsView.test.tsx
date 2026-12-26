/**
 * ChronicleEssentialsView Tests
 *
 * Test cases:
 * - CEV-001: Shows one section at a time behind six tabs, Checklists first
 * - CEV-002: Lists every checklist and item, and toggling an item calls the handler
 * - CEV-003: Arriving with a section in the URL opens it, scrolls to it and focuses it
 * - CEV-004: Choosing a tab reports the section and leaves focus on the tab
 * - CEV-005: Passes the trip to each manager
 * - CEV-006: A section that was opened stays mounted, so its form is not lost
 */
import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ChronicleEssentialsView from '../ChronicleEssentialsView';
import type { Trip } from '../../../../types/trip';
import type { EssentialsSection as Section } from '../../../../utils/chronicleUrlState';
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

function View({ start, onToggle, onSectionChange }: {
  start: Section | null;
  onToggle: () => Promise<void>;
  onSectionChange: (section: Section) => void;
}) {
  const [section, setSection] = useState<Section | null>(start);
  return (
    <ChronicleEssentialsView
      trip={trip}
      locations={[]}
      checklists={checklists}
      onToggleChecklistItem={onToggle}
      section={section}
      onSectionChange={(next) => {
        onSectionChange(next);
        setSection(next);
      }}
    />
  );
}

function setup(section: Section | null = null) {
  const onToggle = vi.fn().mockResolvedValue(undefined);
  const onSectionChange = vi.fn();
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const utils = render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <View start={section} onToggle={onToggle} onSectionChange={onSectionChange} />
      </QueryClientProvider>
    </MemoryRouter>
  );
  return { ...utils, onToggle, onSectionChange, scroll };
}

const tab = (name: string) => screen.getByRole('tab', { name });

describe('ChronicleEssentialsView', () => {
  it('CEV-001: shows one section at a time behind six tabs, Checklists first', () => {
    setup();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Checklists', 'Deadlines', 'Links', 'Companions', 'Emergency', 'Local norms',
    ]);
    expect(tab('Checklists')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(screen.queryByText('Emergency card')).not.toBeInTheDocument();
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

  it('CEV-003: arriving with a section in the URL opens it, scrolls to it and focuses it', async () => {
    const { scroll } = setup('emergency');
    expect(await screen.findByText('Emergency card')).toBeVisible();
    expect(screen.getByRole('tabpanel', { name: 'Emergency' })).toHaveFocus();
    expect(scroll).toHaveBeenCalled();
  });

  it('CEV-004: choosing a tab reports the section and leaves focus on the tab', async () => {
    const user = userEvent.setup();
    const { onSectionChange, scroll } = setup();
    await user.click(tab('Local norms'));
    expect(onSectionChange).toHaveBeenCalledWith('local-norms');
    expect(await screen.findByText('Local norms card JP')).toBeVisible();
    expect(tab('Local norms')).toHaveFocus();
    expect(scroll).not.toHaveBeenCalled();
  });

  it('CEV-005: passes the trip to each manager', async () => {
    setup('deadlines');
    expect(await screen.findByText('Deadlines manager 10')).toBeInTheDocument();
  });

  it('CEV-006: a section that was opened stays mounted, so its form is not lost', async () => {
    const user = userEvent.setup();
    setup('deadlines');
    const deadlines = await screen.findByText('Deadlines manager 10');
    await user.click(tab('Links'));
    expect(await screen.findByText('Links manager')).toBeVisible();
    expect(deadlines).toBeInTheDocument();
    expect(deadlines).not.toBeVisible();
  });
});
