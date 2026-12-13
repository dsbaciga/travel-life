/**
 * LinkPanel - modal stack behaviour
 *
 * Test cases:
 * - LP-001: Escape closes a standalone panel and body scroll is restored
 * - LP-002: Over a Modal, the first Escape closes only the panel, the second closes the Modal
 * - LP-003: The Modal below ignores Tab and the panel keeps focus inside itself
 * - LP-004: The Escape the panel handled does not reach listeners added after it
 * - LP-005: Scroll stays locked until the last of the two closes
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';

const h = vi.hoisted(() => ({
  links: { getAllLinksForEntity: vi.fn(), deleteLink: vi.fn() },
}));
vi.mock('../../services/entityLink.service', () => ({
  entityLinkService: h.links,
  default: h.links,
}));
vi.mock('react-router', () => ({ useNavigate: () => vi.fn() }));
vi.mock('../GeneralEntityPickerModal', () => ({ default: () => null }));
vi.mock('../LinkEditModal', () => ({ default: () => null }));
vi.mock('../PhotoLightbox', () => ({ default: () => null }));

import LinkPanel from '../LinkPanel';
import Modal from '../Modal';
import { getOpenModalCount } from '../../utils/modalStack';

function Harness({ withModal, onPanelClose }: { withModal: boolean; onPanelClose?: () => void }) {
  const [modalOpen, setModalOpen] = useState(withModal);
  const [panelOpen, setPanelOpen] = useState(!withModal);
  return (
    <>
      {withModal && (
        <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Details">
          <button type="button" onClick={() => setPanelOpen(true)}>Modal button</button>
          {panelOpen && (
            <LinkPanel
              tripId={1}
              entityType="ACTIVITY"
              entityId={5}
              onClose={() => {
                onPanelClose?.();
                setPanelOpen(false);
              }}
            />
          )}
        </Modal>
      )}
      {!withModal && panelOpen && (
        <LinkPanel tripId={1} entityType="ACTIVITY" entityId={5} onClose={() => setPanelOpen(false)} />
      )}
    </>
  );
}

// The panel opens from a button inside the Modal, as in the Board's details dialog.
function renderHarness(props: { withModal: boolean }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <Harness {...props} />
    </QueryClientProvider>
  );
  if (props.withModal) fireEvent.click(screen.getByText('Modal button'));
  return view;
}

const panelOpen = () => screen.queryByRole('heading', { name: /links/i }) !== null;
const press = (key: string, init: KeyboardEventInit = {}) =>
  act(() => {
    fireEvent.keyDown(document, { key, ...init });
  });

describe('LinkPanel modal stack', () => {
  beforeEach(() => {
    h.links.getAllLinksForEntity.mockReset();
    h.links.getAllLinksForEntity.mockResolvedValue({ linksFrom: [], linksTo: [] });
    document.body.style.overflow = '';
  });

  it('LP-001: closes a standalone panel on Escape and restores scrolling', async () => {
    renderHarness({ withModal: false });
    expect(document.body.style.overflow).toBe('hidden');
    expect(getOpenModalCount()).toBe(1);

    press('Escape');

    expect(panelOpen()).toBe(false);
    expect(document.body.style.overflow).toBe('');
    expect(getOpenModalCount()).toBe(0);
  });

  it('LP-002: over a Modal, one Escape closes the panel and the next closes the Modal', () => {
    renderHarness({ withModal: true });
    expect(getOpenModalCount()).toBe(2);
    expect(screen.getByText('Modal button')).toBeInTheDocument();

    press('Escape');
    expect(panelOpen()).toBe(false);
    expect(screen.getByText('Modal button')).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');

    press('Escape');
    expect(screen.queryByText('Modal button')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
    expect(getOpenModalCount()).toBe(0);
  });

  it('LP-003: Tab wraps inside the panel, not the Modal below', () => {
    renderHarness({ withModal: true });
    const panelButtons = document.querySelectorAll<HTMLElement>('[aria-modal][role="dialog"] button');
    const lastButton = Array.from(panelButtons)
      .filter((el) => el.closest('[aria-modal]')?.textContent?.includes('Links'))
      .pop() as HTMLElement;
    const panelRoot = lastButton.closest('[role="dialog"]') as HTMLElement;
    const inPanel = Array.from(panelRoot.querySelectorAll<HTMLElement>('button'));
    const last = inPanel[inPanel.length - 1];
    last.focus();

    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    act(() => {
      document.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(inPanel[0]);
  });

  it('LP-004: the Escape the panel handled does not reach listeners added after it', () => {
    renderHarness({ withModal: true });
    // Stands in for a Modal listener that runs after the panel's and could see itself on top
    // once the panel has unregistered.
    const later = vi.fn();
    document.addEventListener('keydown', later);

    press('Escape');
    document.removeEventListener('keydown', later);

    expect(later).not.toHaveBeenCalled();
    expect(screen.getByText('Modal button')).toBeInTheDocument();
  });

  it('LP-005: scroll stays locked while either is open', () => {
    renderHarness({ withModal: true });
    press('Escape');
    expect(document.body.style.overflow).toBe('hidden');
    press('Escape');
    expect(document.body.style.overflow).toBe('');
  });
});
