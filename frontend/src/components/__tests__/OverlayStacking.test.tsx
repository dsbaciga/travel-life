/**
 * Full-screen overlays paint on top of what they were opened from
 *
 * A `fixed` overlay rendered in place is trapped by ancestors with their own stacking context
 * (sticky columns, blurred or transformed cards, faded lightbox controls), so these check where each overlay
 * is attached and that its layer is the higher one.
 *
 * - OS-001: The link panel opened from a card is attached to <body>, not inside the card
 * - OS-002: The receipt viewer opened from the sticky side panel is attached to <body>, above the navbar
 * - OS-003: A linked item opened from the lightbox shows inside it, above the photo
 * - OS-004: Escape on that item closes it and leaves the photo open
 * - OS-005: The link panel opened from the lightbox is not inside the controls that fade out
 * - OS-006: The lightbox ignores its shortcut keys while the link panel is open
 * - OS-007: The capture sheet is above the offline banner
 * - OS-008: Edit on a linked item closes the photo it was opened over, then navigates
 * - OS-009: Opening an item from the link panel closes the photo too
 * - OS-010: The receipt viewer takes focus, keeps Tab, and its Escape leaves the dialog under it open
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router';
import type { ReactElement } from 'react';
import type { Photo } from '../../types/photo';
import { zIndexOf } from '../../test/zIndex';

const h = vi.hoisted(() => ({
  links: { getAllLinksForEntity: vi.fn(), getTripLinkSummary: vi.fn(), deleteLinkById: vi.fn() },
  activity: { getActivityById: vi.fn() },
}));
vi.mock('../../services/entityLink.service', () => ({ entityLinkService: h.links, default: h.links }));
vi.mock('../../services/activity.service', () => ({ default: h.activity }));
vi.mock('../GeneralEntityPickerModal', () => ({ default: () => null }));
vi.mock('../LinkEditModal', () => ({ default: () => null }));
vi.mock('../PhotoDetailsPanel', () => ({ default: () => null }));
vi.mock('../chronicle/TripItemComposerModal', () => ({ default: () => null }));
vi.mock('../../hooks/useActiveTrip', () => ({
  useActiveTrip: () => ({ trip: null, isLoading: false }),
  getDayOfTrip: () => null,
}));
vi.mock('../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: false, isSlowConnection: false }),
}));
vi.mock('../../hooks/useOfflineReady', () => ({ useTotalPendingChanges: () => 0 }));

import LinkButton from '../LinkButton';
import PhotoLightbox from '../PhotoLightbox';
import ReceiptViewer from '../ReceiptViewer';
import Modal from '../Modal';
import CaptureSheet from '../CaptureSheet';
import OfflineIndicator from '../pwa/OfflineIndicator';

/** The app bar's layer (`Navbar.tsx`). */
const NAVBAR_Z = 40;

const photo = { id: 5, tripId: 1, caption: 'Pier', mediaType: 'image', source: 'local' } as unknown as Photo;

function renderApp(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

function renderLightbox() {
  const props = { onClose: vi.fn(), onNavigate: vi.fn() };
  const next = { ...photo, id: 6 } as Photo;
  renderApp(<><PhotoLightbox photo={photo} photos={[photo, next]} getPhotoUrl={() => '/x.jpg'} tripId={1} {...props} /><Where /></>);
  return { ...props, lightbox: screen.getByRole('dialog', { name: 'Photo lightbox' }) };
}

const press = (key: string) => act(() => void fireEvent.keyDown(document, { key }));

beforeEach(() => {
  vi.clearAllMocks();
  h.links.getTripLinkSummary.mockResolvedValue({});
  h.links.getAllLinksForEntity.mockResolvedValue({
    linksFrom: [
      {
        id: 1,
        tripId: 1,
        sourceType: 'PHOTO',
        sourceId: 5,
        targetType: 'ACTIVITY',
        targetId: 2,
        relationship: 'RELATED',
        targetEntity: { id: 2, name: 'Wine cellar' },
      },
    ],
    linksTo: [],
    summary: { entityType: 'PHOTO', entityId: 5, linkCounts: { ACTIVITY: 1 }, totalLinks: 1 },
  });
  h.activity.getActivityById.mockResolvedValue({ id: 2, tripId: 1, name: 'Wine cellar' });
});

describe('overlay stacking', () => {
  it('OS-001: attaches the link panel to <body> when opened from a card', () => {
    renderApp(
      <div className="card">
        <LinkButton tripId={1} entityType="SAVED_LINK" entityId={3} />
      </div>
    );
    fireEvent.click(screen.getByRole('button', { name: /linked items/ }));

    const panel = screen.getByRole('dialog', { name: /links/i });
    expect(panel.parentElement).toBe(document.body);
    expect(zIndexOf(panel)).toBeGreaterThan(NAVBAR_Z);
  });

  it('OS-002: attaches the receipt viewer to <body>, above the navbar', () => {
    renderApp(
      <aside className="sticky">
        <ReceiptViewer path="/uploads/receipts/r.jpg" title="Museum" onClose={vi.fn()} />
      </aside>
    );

    const viewer = screen.getByRole('dialog', { name: 'Receipt for Museum' });
    expect(viewer.parentElement).toBe(document.body);
    expect(zIndexOf(viewer)).toBeGreaterThan(NAVBAR_Z);
  });

  it('OS-003: shows a linked item inside the lightbox it was opened from', async () => {
    const { lightbox } = renderLightbox();
    fireEvent.click(await screen.findByRole('button', { name: /Wine cellar/ }));

    expect(screen.getByRole('dialog', { name: /Details/ }).parentElement).toBe(lightbox);
  });

  it('OS-004: closes only the linked item on Escape', async () => {
    const { onClose } = renderLightbox();
    fireEvent.click(await screen.findByRole('button', { name: /Wine cellar/ }));

    press('Escape');
    expect(screen.queryByRole('dialog', { name: /Details/ })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    press('Escape');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('OS-005: keeps the link panel out of the lightbox controls that fade', () => {
    const { lightbox } = renderLightbox();
    fireEvent.click(screen.getByRole('button', { name: /linked items/ }));

    expect(screen.getByRole('dialog', { name: /^Links/i }).parentElement).toBe(lightbox);
  });

  it('OS-006: ignores lightbox shortcuts while the link panel is open', () => {
    const { onNavigate } = renderLightbox();
    fireEvent.click(screen.getByRole('button', { name: /linked items/ }));
    press('ArrowRight');
    expect(onNavigate).not.toHaveBeenCalled();

    press('Escape');
    press('ArrowRight');
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('OS-008: closes the photo when a linked item is edited', async () => {
    const { onClose } = renderLightbox();
    fireEvent.click(await screen.findByRole('button', { name: /Wine cellar/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('where')).toHaveTextContent('item=activity-2');
  });

  it('OS-009: closes the photo when the link panel opens an item', async () => {
    const { onClose } = renderLightbox();
    fireEvent.click(screen.getByRole('button', { name: /linked items/ }));
    const panel = screen.getByRole('dialog', { name: /^Links/i });
    fireEvent.click(await within(panel).findByText('Wine cellar'));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('where')).toHaveTextContent('item=activity-2');
  });

  it('OS-010: gives the receipt viewer the keyboard while it is over a dialog', () => {
    const closeModal = vi.fn();
    const closeReceipt = vi.fn();
    const modal = (receipt: boolean) => (
      <Modal isOpen onClose={closeModal} title="Expense">
        <button type="button">Save</button>
        {receipt && <ReceiptViewer path="/r.jpg" title="Museum" onClose={closeReceipt} />}
      </Modal>
    );
    const { rerender } = render(modal(false));
    rerender(modal(true));

    const close = within(screen.getByRole('dialog', { name: 'Receipt for Museum' })).getByRole('button', { name: 'Close' });
    expect(close).toHaveFocus();
    press('Tab');
    expect(close).toHaveFocus();
    press('Escape');
    expect(closeReceipt).toHaveBeenCalledTimes(1);
    expect(closeModal).not.toHaveBeenCalled();
  });

  it('OS-007: shows the capture sheet above the offline banner', () => {
    renderApp(
      <>
        <CaptureSheet isOpen onClose={vi.fn()} />
        <OfflineIndicator position="top" />
      </>
    );

    const sheet = screen.getByRole('dialog', { name: 'Add to trip' });
    const banner = screen.getByText("You're offline").closest<HTMLElement>('[role="status"]')!;
    expect(zIndexOf(sheet)).toBeGreaterThan(zIndexOf(banner));
  });
});
