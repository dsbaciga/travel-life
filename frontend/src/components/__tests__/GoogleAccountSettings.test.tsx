/**
 * GoogleAccountSettings - shared Google credentials and per-feature connections
 *
 * Test cases:
 * - GAS-001: Saves credentials, sending the secret only when one was typed
 * - GAS-002: Connect buttons ask for the right features and return to the Integrations tab
 * - GAS-003: Disconnect confirms with every active feature named
 * - GAS-004: Saving different credentials while connected asks first
 * - GAS-005: The callback shows its message once and strips the params, keeping tab
 * - GAS-006: scope_not_granted and unknown reasons get their own messages
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { GoogleAuthSettings } from '../../types/googleAuth';

const h = vi.hoisted(() => ({
  svc: { getSettings: vi.fn(), updateSettings: vi.fn(), getAuthUrl: vi.fn(), disconnect: vi.fn() },
  confirm: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('../../services/googleAuth.service', () => ({ default: h.svc }));
vi.mock('react-hot-toast', () => ({ default: h.toast }));
vi.mock('../../hooks/useConfirmDialog', () => ({
  useConfirmDialog: () => ({ confirm: h.confirm, ConfirmDialogComponent: () => null }),
}));

import GoogleAccountSettings from '../GoogleAccountSettings';

const base = (over: Partial<GoogleAuthSettings> = {}): GoogleAuthSettings => ({
  clientId: 'id-1',
  clientSecretSet: true,
  configured: true,
  redirectUri: 'https://example.com/api/google-auth/callback',
  accountEmail: 'me@example.com',
  features: { photos: { connected: false }, drive: { connected: false, authExpired: false } },
  ...over,
});
const connectedBoth = base({
  features: { photos: { connected: true }, drive: { connected: true, authExpired: false } },
});

function Search() {
  return <div data-testid="search">{useLocation().search}</div>;
}
const renderAt = (url = '/settings?tab=integrations') => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[url]}>
        <GoogleAccountSettings />
        <Search />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  h.confirm.mockResolvedValue(true);
});

describe('GoogleAccountSettings', () => {
  it('GAS-001: saves credentials and only sends a secret that was typed', async () => {
    h.svc.getSettings.mockResolvedValue(base());
    h.svc.updateSettings.mockResolvedValue(base());
    renderAt();
    await screen.findByLabelText('OAuth Client ID');
    fireEvent.click(screen.getByRole('button', { name: 'Save credentials' }));
    await waitFor(() =>
      expect(h.svc.updateSettings).toHaveBeenCalledWith({ clientId: 'id-1' })
    );
    expect(h.confirm).not.toHaveBeenCalled();
  });

  it('GAS-002: connect buttons request the features and return to integrations', async () => {
    h.svc.getSettings.mockResolvedValue(base());
    h.svc.getAuthUrl.mockResolvedValue({ url: 'about:blank#photos' });
    renderAt();
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Photos' }));
    await waitFor(() =>
      expect(h.svc.getAuthUrl).toHaveBeenCalledWith(['photos'], 'integrations')
    );
    expect(screen.getByRole('button', { name: 'Connect Drive' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Connect Photos and Drive' })).toBeTruthy();
  });

  it('GAS-003: disconnect names every active feature', async () => {
    h.svc.getSettings.mockResolvedValue(connectedBoth);
    h.svc.disconnect.mockResolvedValue(base());
    renderAt();
    const disconnect = await screen.findByRole('button', { name: 'Disconnect Google account' });
    expect(screen.getByText('Manage backups and schedule')).toBeTruthy();
    fireEvent.click(disconnect);
    await waitFor(() => expect(h.svc.disconnect).toHaveBeenCalled());
    const options = h.confirm.mock.calls[0][0];
    expect(options.message).toContain('Google Photos and Google Drive backups');
  });

  it('GAS-004: different credentials while connected are confirmed, and a no answer saves nothing', async () => {
    h.svc.getSettings.mockResolvedValue(connectedBoth);
    h.confirm.mockResolvedValue(false);
    renderAt();
    fireEvent.change(await screen.findByLabelText('OAuth Client ID'), { target: { value: 'id-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save credentials' }));
    await waitFor(() => expect(h.confirm).toHaveBeenCalled());
    expect(h.svc.updateSettings).not.toHaveBeenCalled();
  });

  it('GAS-005: shows the callback result once and strips the params but keeps tab', async () => {
    h.svc.getSettings.mockResolvedValue(connectedBoth);
    renderAt('/settings?tab=integrations&google_auth=connected');
    expect(await screen.findByText('Google account connected.')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('search').textContent).toBe('?tab=integrations'));
    expect(h.toast.success).toHaveBeenCalledTimes(1);
  });

  it('GAS-006: names scope_not_granted and falls back for unknown reasons', async () => {
    h.svc.getSettings.mockResolvedValue(base());
    const first = renderAt('/settings?tab=integrations&google_auth=error&reason=scope_not_granted');
    expect(await screen.findByText(/didn't give Travel Life the access/)).toBeTruthy();
    first.unmount();
    renderAt('/settings?tab=integrations&google_auth=error&reason=whatever');
    expect(await screen.findByText("Couldn't connect your Google account. Try again.")).toBeTruthy();
  });

  it('GAS-007: setup opens the panel without a message or toast', async () => {
    h.svc.getSettings.mockResolvedValue(base());
    renderAt('/settings?tab=integrations&google_auth=setup');
    await screen.findByLabelText('OAuth Client ID');
    expect(h.toast.success).not.toHaveBeenCalled();
    expect(h.toast.error).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId('search').textContent).toBe('?tab=integrations'));
  });
});
