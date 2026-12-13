/**
 * LinkPanel sub-dialogs - modal stack behaviour
 *
 * Test cases:
 * - LPS-001: The add-link dialog keeps body scroll locked while it opens and closes over the panel
 * - LPS-002: One Escape in the add-link dialog closes only it; the next closes the panel
 * - LPS-003: The edit-link dialog keeps body scroll locked while it opens and closes over the panel
 * - LPS-004: One Escape in the edit-link dialog closes only it
 * - LPS-005: Focus returns to the control that opened the dialog
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';

const h = vi.hoisted(() => ({
  links: { getAllLinksForEntity: vi.fn(), updateLink: vi.fn(), deleteLinkById: vi.fn() },
}));
vi.mock('../../services/entityLink.service', () => ({
  entityLinkService: h.links,
  default: h.links,
}));
vi.mock('react-router', () => ({ useNavigate: () => vi.fn() }));
vi.mock('../../hooks/useEntityFetcher', () => ({
  useEntityFetcher: () => ({
    entities: [],
    loading: false,
    loadingMore: false,
    hasMore: false,
    total: 0,
    loadMore: vi.fn(),
  }),
  useEntityFilter: () => ({ filtered: [] }),
}));
vi.mock('../PhotoLightbox', () => ({ default: () => null }));

import LinkPanel from '../LinkPanel';
import { getOpenModalCount } from '../../utils/modalStack';

const oneLink = {
  linksFrom: [
    {
      id: 9,
      tripId: 1,
      sourceType: 'ACTIVITY',
      sourceId: 5,
      targetType: 'LOCATION',
      targetId: 11,
      relationship: 'RELATED',
      notes: null,
      targetEntity: { id: 11, name: 'Marriott' },
    },
  ],
  linksTo: [],
  summary: { totalLinks: 1 },
};

function Host() {
  const [open, setOpen] = useState(true);
  return open ? <LinkPanel tripId={1} entityType="ACTIVITY" entityId={5} onClose={() => setOpen(false)} /> : null;
}

async function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Host />
    </QueryClientProvider>
  );
  await screen.findByText('Marriott');
}

const press = (key: string) =>
  act(() => {
    fireEvent.keyDown(document, { key });
  });
const panelOpen = () => screen.queryByRole('heading', { name: /^links$/i }) !== null;
const addOpen = () => screen.queryByText(/add link/i, { selector: 'h3' }) !== null || document.getElementById('entity-picker-title') !== null;
const editOpen = () => document.getElementById('link-edit-title') !== null;

describe('LinkPanel sub-dialogs', () => {
  beforeEach(() => {
    h.links.getAllLinksForEntity.mockReset();
    h.links.getAllLinksForEntity.mockResolvedValue(oneLink);
    document.body.style.overflow = '';
  });

  it('LPS-001/002: add-link dialog keeps scroll locked and takes one Escape', async () => {
    await renderPanel();
    const opener = screen.getByRole('button', { name: 'Add link' });
    fireEvent.click(opener);
    expect(addOpen()).toBe(true);
    expect(getOpenModalCount()).toBe(2);

    press('Escape');
    expect(addOpen()).toBe(false);
    expect(panelOpen()).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');
    expect(getOpenModalCount()).toBe(1);

    press('Escape');
    expect(panelOpen()).toBe(false);
    expect(document.body.style.overflow).toBe('');
  });

  it('LPS-003/004: edit-link dialog keeps scroll locked and takes one Escape', async () => {
    await renderPanel();
    fireEvent.click(screen.getByTitle('Edit link'));
    expect(editOpen()).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');

    press('Escape');
    expect(editOpen()).toBe(false);
    expect(panelOpen()).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');

    press('Escape');
    expect(panelOpen()).toBe(false);
    expect(document.body.style.overflow).toBe('');
  });

  it('LPS-005: focus returns to the Edit button after the edit dialog closes', async () => {
    await renderPanel();
    const edit = screen.getByTitle('Edit link');
    edit.focus();
    fireEvent.click(edit);
    await waitFor(() => expect(editOpen()).toBe(true));
    press('Escape');
    expect(document.activeElement).toBe(edit);
  });
});
