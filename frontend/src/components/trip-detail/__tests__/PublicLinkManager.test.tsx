import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PublicLinkManager from '../PublicLinkManager';

const h = vi.hoisted(() => ({
  getTripById: vi.fn(),
  enableShare: vi.fn(),
  rotateShareToken: vi.fn(),
  disableShare: vi.fn(),
}));

vi.mock('../../../services/trip.service', () => ({ default: { getTripById: h.getTripById } }));
vi.mock('../../../services/share.service', () => ({
  default: {
    enableShare: h.enableShare,
    rotateShareToken: h.rotateShareToken,
    disableShare: h.disableShare,
  },
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const TOKEN = 'c'.repeat(64);

function renderManager(isOwner: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PublicLinkManager tripId={9} isOwner={isOwner} />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  Object.values(h).forEach((fn) => fn.mockReset());
  h.enableShare.mockResolvedValue({ shareEnabled: true, shareToken: TOKEN, sharePath: `/share/${TOKEN}` });
  h.rotateShareToken.mockResolvedValue({ shareEnabled: true, shareToken: 'd'.repeat(64), sharePath: '/share/x' });
  h.disableShare.mockResolvedValue({ shareEnabled: false, shareToken: TOKEN, sharePath: `/share/${TOKEN}` });
});

describe('PublicLinkManager', () => {
  it('renders nothing and loads nothing for someone who is not the owner', () => {
    const { container } = renderManager(false);
    expect(container).toBeEmptyDOMElement();
    expect(h.getTripById).not.toHaveBeenCalled();
  });

  it('never creates a link on its own: it waits for the owner to press Create', async () => {
    h.getTripById.mockResolvedValue({ id: 9, shareEnabled: false, shareToken: null });
    renderManager(true);

    const create = await screen.findByRole('button', { name: 'Create public link' });
    expect(h.enableShare).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox', { name: 'Public link' })).toBeNull();

    fireEvent.click(create);
    await waitFor(() => expect(h.enableShare).toHaveBeenCalledWith(9));
  });

  it('says what viewers can and cannot see', async () => {
    h.getTripById.mockResolvedValue({ id: 9, shareEnabled: false, shareToken: null });
    renderManager(true);
    await screen.findByRole('button', { name: 'Create public link' });
    expect(screen.getByText('Viewers can see')).toBeInTheDocument();
    expect(screen.getByText("Viewers can't see")).toBeInTheDocument();
    expect(screen.getByText(/Confirmation numbers/)).toBeInTheDocument();
  });

  it('shows the link with a copy button when sharing is on', async () => {
    h.getTripById.mockResolvedValue({ id: 9, shareEnabled: true, shareToken: TOKEN });
    renderManager(true);
    const input = await screen.findByRole('textbox', { name: 'Public link' });
    expect((input as HTMLInputElement).value).toBe(`${window.location.origin}/share/${TOKEN}`);
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
  });

  it('asks before replacing the link, and does nothing on cancel', async () => {
    h.getTripById.mockResolvedValue({ id: 9, shareEnabled: true, shareToken: TOKEN });
    renderManager(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Replace link' }));

    expect(await screen.findByText('Replace the public link?')).toBeInTheDocument();
    expect(h.rotateShareToken).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByText('Replace the public link?')).toBeNull());
    expect(h.rotateShareToken).not.toHaveBeenCalled();
  });

  it('replaces the link after the owner confirms', async () => {
    h.getTripById.mockResolvedValue({ id: 9, shareEnabled: true, shareToken: TOKEN });
    renderManager(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Replace link' }));
    await screen.findByText('Replace the public link?');
    // The first match is the page button; the dialog's confirm button is the last one rendered.
    const buttons = screen.getAllByRole('button', { name: 'Replace link' });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(h.rotateShareToken).toHaveBeenCalledWith(9));
  });

  it('asks before turning the link off', async () => {
    h.getTripById.mockResolvedValue({ id: 9, shareEnabled: true, shareToken: TOKEN });
    renderManager(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off' }));
    expect(await screen.findByText('Turn off the public link?')).toBeInTheDocument();
    expect(h.disableShare).not.toHaveBeenCalled();

    const buttons = screen.getAllByRole('button', { name: 'Turn off' });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(h.disableShare).toHaveBeenCalledWith(9));
  });

  it('offers to turn a disabled link back on instead of creating a second one', async () => {
    h.getTripById.mockResolvedValue({ id: 9, shareEnabled: false, shareToken: TOKEN });
    renderManager(true);
    expect(await screen.findByRole('button', { name: 'Turn link on' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Public link' })).toBeNull();
  });
});
