/**
 * BrowserExtensionSettings Tests
 *
 * Test cases:
 * - BEXT-UI-001: With no browsers connected the panel is Off
 * - BEXT-UI-002: Connections list their dates on the user's clock, and "Not used yet"
 * - BEXT-UI-003: Connecting sends a browser name and shows <origin>#<token>
 * - BEXT-UI-004: Copy puts exactly the connection code on the clipboard
 * - BEXT-UI-005: Disconnect asks first, then removes the connection and its code
 * - BEXT-UI-006: Cancelling the confirmation keeps the connection
 * - BEXT-UI-007: A refused connection shows the server's message
 * - BEXT-UI-008: describeBrowser names common browsers
 * - BEXT-UI-009: getServerOrigin has no path or trailing slash
 * - BEXT-UI-010: A double click connects once, showing "Connecting…"
 * - BEXT-UI-011: Disconnecting leaves the Connect button alone
 * - BEXT-UI-012: The code does not come back after the panel is remounted
 * - BEXT-UI-013: Hide code removes it
 * - BEXT-UI-014: A failed load, disconnect or copy says so
 * - BEXT-UI-015: Disconnecting another browser keeps the new code
 * - BEXT-UI-016: The setup steps and the permission sentence
 * - BEXT-UI-017: A sub-path VITE_API_URL gives a bare origin in the code
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render as rtlRender, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';

const render = (ui: ReactElement) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return rtlRender(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
};

vi.mock('../../services/browserExtension.service', () => {
  const mockService = {
    getConnections: vi.fn(),
    createConnection: vi.fn(),
    deleteConnection: vi.fn(),
  };
  return { browserExtensionService: mockService, default: mockService };
});

vi.mock('../../hooks/useTimezoneResolver', () => ({
  useTimezoneResolver: () => () => 'America/New_York',
}));

import BrowserExtensionSettings from '../BrowserExtensionSettings';
import browserExtensionService from '../../services/browserExtension.service';
import { describeBrowser } from '../../utils/browserName';
import { getServerOrigin } from '../../lib/config';

const TOKEN = `tlx_${'ab'.repeat(32)}`;
const CONNECTION = {
  id: 1,
  name: 'Chrome on Windows',
  // Evening of Nov 30 in New York.
  createdAt: '2026-12-01T02:00:00.000Z',
  lastUsedAt: null,
};

const service = vi.mocked(browserExtensionService);
const writeText = vi.fn(async () => undefined);

describe('BrowserExtensionSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    service.getConnections.mockResolvedValue([]);
    service.createConnection.mockResolvedValue({ ...CONNECTION, token: TOKEN });
    service.deleteConnection.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const connect = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Connect a browser' }));
    return (await screen.findByLabelText('Connection code')) as HTMLInputElement;
  };

  it('BEXT-UI-001: is Off with nothing connected', async () => {
    render(<BrowserExtensionSettings />);

    expect(await screen.findByText('Off')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Disconnect/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Connection code')).not.toBeInTheDocument();
  });

  it('BEXT-UI-002: lists connections with dates in the user timezone', async () => {
    service.getConnections.mockResolvedValue([
      CONNECTION,
      { ...CONNECTION, id: 2, name: 'Edge on Mac', lastUsedAt: '2026-12-20T15:00:00.000Z' },
    ]);
    render(<BrowserExtensionSettings />);

    expect(await screen.findByText('On')).toBeInTheDocument();
    expect(screen.getByText('Connected Nov 30, 2026 · Not used yet')).toBeInTheDocument();
    expect(
      screen.getByText('Connected Nov 30, 2026 · Last used Dec 20, 2026')
    ).toBeInTheDocument();
  });

  it('BEXT-UI-003: shows the one-time connection code', async () => {
    render(<BrowserExtensionSettings />);
    const input = await connect();

    expect(service.createConnection).toHaveBeenCalledWith(
      describeBrowser(navigator.userAgent)
    );
    expect(input.value).toBe(`${getServerOrigin()}#${TOKEN}`);
    expect(screen.getByText(/shown only once/i)).toBeInTheDocument();
    await waitFor(() => expect(service.getConnections).toHaveBeenCalledTimes(2));
  });

  it('BEXT-UI-004: copies the code', async () => {
    render(<BrowserExtensionSettings />);
    const input = await connect();

    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));

    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(input.value);
  });

  it('BEXT-UI-005: disconnects after confirming and drops the code', async () => {
    service.getConnections.mockResolvedValueOnce([]).mockResolvedValueOnce([CONNECTION]);
    render(<BrowserExtensionSettings />);
    await connect();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Disconnect Chrome on Windows' })
    );
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Disconnect Chrome on Windows?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));

    await waitFor(() => expect(service.deleteConnection).toHaveBeenCalledWith(1));
    await waitFor(() =>
      expect(screen.queryByLabelText('Connection code')).not.toBeInTheDocument()
    );
    expect(await screen.findByText('Off')).toBeInTheDocument();
  });

  it('BEXT-UI-006: keeps the connection when the confirmation is cancelled', async () => {
    service.getConnections.mockResolvedValue([CONNECTION]);
    render(<BrowserExtensionSettings />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Disconnect Chrome on Windows' })
    );
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(service.deleteConnection).not.toHaveBeenCalled();
  });

  it('BEXT-UI-007: shows the server message when connecting is refused', async () => {
    const message = 'You already have 10 browsers connected. Disconnect one first.';
    service.createConnection.mockRejectedValue({ response: { data: { message } } });
    render(<BrowserExtensionSettings />);

    fireEvent.click(await screen.findByRole('button', { name: 'Connect a browser' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('BEXT-UI-008: names common browsers', () => {
    const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
    expect(describeBrowser(`${windows} Chrome/140.0 Safari/537.36`)).toBe('Chrome on Windows');
    expect(describeBrowser(`${windows} Chrome/140.0 Safari/537.36 Edg/140.0`)).toBe(
      'Edge on Windows'
    );
    expect(
      describeBrowser('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605')
    ).toBe('Safari on Mac');
    expect(describeBrowser('something else')).toBe('Browser');
  });

  it('BEXT-UI-009: gives a bare origin', () => {
    vi.stubEnv('VITE_API_URL', 'https://api.example.com:8443/api/');
    expect(getServerOrigin()).toBe('https://api.example.com:8443');

    vi.stubEnv('VITE_API_URL', '/api');
    expect(getServerOrigin()).toBe(window.location.origin);
  });
  const disconnect = async (name: string) => {
    fireEvent.click(await screen.findByRole('button', { name: `Disconnect ${name}` }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
  };

  it('BEXT-UI-010: connects once on a double click', async () => {
    service.createConnection.mockReturnValue(new Promise(() => {}));
    render(<BrowserExtensionSettings />);
    const button = await screen.findByRole('button', { name: 'Connect a browser' });

    // Both clicks land before React re-renders, so `disabled` cannot help.
    act(() => {
      button.click();
      button.click();
    });

    expect(service.createConnection).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Connecting…' })).toBeDisabled();
  });

  it('BEXT-UI-011: leaves the Connect button alone while disconnecting', async () => {
    service.getConnections.mockResolvedValue([CONNECTION]);
    service.deleteConnection.mockReturnValue(new Promise(() => {}));
    render(<BrowserExtensionSettings />);

    await disconnect(CONNECTION.name);
    await waitFor(() => expect(service.deleteConnection).toHaveBeenCalled());

    expect(screen.getByRole('button', { name: 'Connect a browser' })).toBeEnabled();
  });

  it('BEXT-UI-012: does not show the code again after a remount', async () => {
    const first = render(<BrowserExtensionSettings />);
    await connect();
    first.unmount();

    service.getConnections.mockResolvedValue([CONNECTION]);
    render(<BrowserExtensionSettings />);

    expect(await screen.findByText('On')).toBeInTheDocument();
    expect(screen.queryByLabelText('Connection code')).not.toBeInTheDocument();
  });

  it('BEXT-UI-013: hides the code', async () => {
    render(<BrowserExtensionSettings />);
    await connect();

    fireEvent.click(screen.getByRole('button', { name: 'Hide code' }));

    expect(screen.queryByLabelText('Connection code')).not.toBeInTheDocument();
  });

  it('BEXT-UI-014: says when loading fails, and shows no on/off status', async () => {
    service.getConnections.mockRejectedValue(new Error('offline'));
    render(<BrowserExtensionSettings />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't load your connected browsers."
    );
    expect(screen.queryByText('Off')).not.toBeInTheDocument();
  });

  it('BEXT-UI-014: says when disconnecting fails', async () => {
    service.getConnections.mockResolvedValue([CONNECTION]);
    service.deleteConnection.mockRejectedValue(new Error('offline'));
    render(<BrowserExtensionSettings />);

    await disconnect(CONNECTION.name);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't disconnect that browser."
    );
  });

  it('BEXT-UI-014: says when copying fails', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'));
    render(<BrowserExtensionSettings />);
    await connect();

    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't copy the code.");
  });

  it('BEXT-UI-015: keeps the new code when another browser is disconnected', async () => {
    const other = { ...CONNECTION, id: 2, name: 'Edge on Mac' };
    service.getConnections.mockResolvedValue([CONNECTION, other]);
    render(<BrowserExtensionSettings />);
    await connect();

    await disconnect(other.name);
    await waitFor(() => expect(service.deleteConnection).toHaveBeenCalledWith(2));
    await waitFor(() => expect(service.getConnections).toHaveBeenCalledTimes(3));

    expect(screen.getByLabelText('Connection code')).toBeInTheDocument();
  });

  it('BEXT-UI-016: explains the setup and what the code can do', async () => {
    render(<BrowserExtensionSettings />);
    await connect();

    expect(
      screen.getByText('Open the extension’s options, paste the code, choose Connect, then Allow.')
    ).toBeInTheDocument();
    expect(
      screen.getByText(/your username and your trips’ names, dates and status, and save links/)
    ).toBeInTheDocument();
    expect(screen.getByText('How to set it up')).toHaveClass('min-h-[44px]');
  });

  it('BEXT-UI-017: leaves a VITE_API_URL sub-path out of the code', async () => {
    vi.stubEnv('VITE_API_URL', 'https://host.example/travel/api');
    render(<BrowserExtensionSettings />);

    expect((await connect()).value).toBe(`https://host.example#${TOKEN}`);
  });
});
