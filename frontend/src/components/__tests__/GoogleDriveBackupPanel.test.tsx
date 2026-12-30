/**
 * GoogleDriveBackupPanel - Google Drive backups on the Backup tab
 *
 * Test cases:
 * - GDB-001: Not configured shows the setup link
 * - GDB-002: Configured but not connected connects Drive right here, returning to the backup tab
 * - GDB-003: An expired connection shows the reconnect banner
 * - GDB-004: Back up now refreshes the list
 * - GDB-005: Saving the schedule sends the form and names the timezone; weekday only for weekly
 * - GDB-006: Restore confirms, then restores with the chosen options
 * - GDB-007: Delete confirms before moving to Trash
 * - GDB-008: A failed list shows a retry and keeps the schedule form; Show more appends the next page
 * - GDB-009: Only https links to Drive are rendered
 * - GDB-010: Actions are disabled while one is running
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { GoogleDriveBackup, GoogleDriveSettings } from '../../types/googleDrive';

const h = vi.hoisted(() => ({
  drive: {
    getSettings: vi.fn(),
    updateSettings: vi.fn(),
    listBackups: vi.fn(),
    createBackup: vi.fn(),
    downloadBackup: vi.fn(),
    restoreBackup: vi.fn(),
    deleteBackup: vi.fn(),
  },
  auth: { getAuthUrl: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('../../services/googleDrive.service', () => ({ default: h.drive }));
vi.mock('../../services/googleAuth.service', () => ({ default: h.auth }));
vi.mock('react-hot-toast', () => ({ default: h.toast }));
vi.mock('../../utils/backupRestore', async (orig) => ({
  ...(await orig<typeof import('../../utils/backupRestore')>()),
  reloadAfterRestore: vi.fn(),
}));

import GoogleDriveBackupPanel from '../GoogleDriveBackupPanel';

const settings = (over: Partial<GoogleDriveSettings> = {}): GoogleDriveSettings => ({
  configured: true,
  connected: true,
  authExpired: false,
  accountEmail: 'me@example.com',
  folder: { id: 'f1', name: 'Travel Life Backups', webViewLink: 'https://drive.google.com/drive/folders/f1' },
  autoBackupEnabled: false,
  frequency: 'daily',
  hour: 3,
  dayOfWeek: 0,
  retentionCount: 10,
  timezone: 'Europe/Lisbon',
  lastBackupAt: null,
  lastBackupStatus: null,
  lastBackupError: null,
  ...over,
});
const backup = (id: string, over: Partial<GoogleDriveBackup> = {}): GoogleDriveBackup => ({
  id,
  name: `travel-life-backup-${id}.json`,
  size: 2048,
  createdTime: '2026-12-01T10:00:00.000Z',
  webViewLink: `https://drive.google.com/file/d/${id}/view`,
  kind: 'manual',
  backupVersion: '1.12.0',
  tripCount: 3,
  ...over,
});
const stats = {
  tripsImported: 1, locationsImported: 2, photosImported: 3, activitiesImported: 4,
  transportationImported: 0, lodgingImported: 0, journalEntriesImported: 0, tagsImported: 0, companionsImported: 0,
};

const confirm = vi.fn();
const renderPanel = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/settings?tab=backup']}>
        <GoogleDriveBackupPanel confirm={confirm} />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

beforeEach(() => {
  vi.resetAllMocks();
  confirm.mockResolvedValue(true);
  h.drive.getSettings.mockResolvedValue(settings());
  h.drive.listBackups.mockResolvedValue({ backups: [backup('aaaaaaaaaa')], nextPageToken: null });
});

describe('GoogleDriveBackupPanel', () => {
  it('GDB-001: not configured links to the setup step', async () => {
    h.drive.getSettings.mockResolvedValue(settings({ configured: false, connected: false }));
    renderPanel();
    const link = await screen.findByRole('link', { name: 'Set up Google account' });
    expect(link.getAttribute('href')).toBe('/settings?tab=integrations&google_auth=setup');
  });

  it('GDB-002: connects Drive in place and returns to the backup tab', async () => {
    h.drive.getSettings.mockResolvedValue(settings({ connected: false }));
    h.auth.getAuthUrl.mockResolvedValue({ url: 'about:blank#drive' });
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Google Drive' }));
    await waitFor(() => expect(h.auth.getAuthUrl).toHaveBeenCalledWith(['drive'], 'backup'));
  });

  it('GDB-003: shows the reconnect banner when access expired', async () => {
    h.drive.getSettings.mockResolvedValue(settings({ connected: false, authExpired: true }));
    renderPanel();
    expect(await screen.findByText(/Google Drive access expired/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reconnect Google Drive' })).toBeTruthy();
  });

  it('GDB-004: a manual backup toasts and reloads the list', async () => {
    h.drive.createBackup.mockResolvedValue(backup('bbbbbbbbbb'));
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Back up to Google Drive' }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith('Backup saved to Google Drive'));
    await waitFor(() => expect(h.drive.listBackups).toHaveBeenCalledTimes(2));
  });

  it('GDB-005: saves the schedule, shows the timezone, and offers the weekday only for weekly', async () => {
    h.drive.updateSettings.mockResolvedValue(settings({ autoBackupEnabled: true, retentionCount: 10 }));
    renderPanel();
    await screen.findByText('Runs at this hour in Europe/Lisbon.');
    expect(screen.queryByLabelText('Day of week')).toBeNull();
    fireEvent.click(screen.getByLabelText('Back up automatically'));
    fireEvent.change(screen.getByLabelText('Frequency'), { target: { value: 'weekly' } });
    expect(screen.getByLabelText('Day of week')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save schedule' }));
    await waitFor(() =>
      expect(h.drive.updateSettings).toHaveBeenCalledWith({
        autoBackupEnabled: true, frequency: 'weekly', hour: 3, dayOfWeek: 0, retentionCount: 10,
      })
    );
    const retention = screen.getByLabelText('Keep last') as HTMLSelectElement;
    expect(Array.from(retention.options).map((o) => o.value)).toEqual(['5', '10', '20', '30', '50']);
  });

  it('GDB-005b: a saved retention outside the usual choices is still offered', async () => {
    h.drive.getSettings.mockResolvedValue(settings({ retentionCount: 7 }));
    renderPanel();
    const retention = (await screen.findByLabelText('Keep last')) as HTMLSelectElement;
    expect(Array.from(retention.options).map((o) => o.value)).toEqual(['5', '7', '10', '20', '30', '50']);
  });

  it('GDB-006: restore confirms first, then restores with the options', async () => {
    h.drive.restoreBackup.mockResolvedValue({ message: 'ok', stats });
    renderPanel();
    fireEvent.click(await screen.findByLabelText('Clear existing data (recommended)'));
    fireEvent.click(screen.getByRole('button', { name: /^Restore backup from/ }));
    await waitFor(() =>
      expect(h.drive.restoreBackup).toHaveBeenCalledWith('aaaaaaaaaa', { clearExistingData: false, importPhotos: true })
    );
    expect(confirm.mock.calls[0][0].variant).toBe('danger');
    expect(confirm.mock.calls[0][0].message).toContain('merged');
  });

  it('GDB-006b: declining the restore confirmation does nothing', async () => {
    confirm.mockResolvedValue(false);
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: /^Restore backup from/ }));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(h.drive.restoreBackup).not.toHaveBeenCalled();
  });

  it('GDB-007: delete confirms, then removes the row', async () => {
    h.drive.deleteBackup.mockResolvedValue(undefined);
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: /^Delete backup from/ }));
    await waitFor(() => expect(h.drive.deleteBackup).toHaveBeenCalledWith('aaaaaaaaaa'));
    expect(confirm.mock.calls[0][0].title).toBe('Move backup to Google Drive Trash?');
    await waitFor(() => expect(screen.getByText('No backups in Google Drive yet')).toBeTruthy());
  });

  it('GDB-008: a failed list keeps the form and retries; Show more appends', async () => {
    h.drive.listBackups.mockRejectedValueOnce(new Error('nope'));
    renderPanel();
    expect(await screen.findByText(/couldn't load your backups/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save schedule' })).toBeTruthy();
    h.drive.listBackups
      .mockResolvedValueOnce({ backups: [backup('aaaaaaaaaa')], nextPageToken: 'tok' })
      .mockResolvedValueOnce({ backups: [backup('cccccccccc')], nextPageToken: null });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(h.drive.listBackups).toHaveBeenLastCalledWith('tok'));
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Restore backup from/ })).toHaveLength(2));
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('GDB-009: only https Drive links are rendered', async () => {
    h.drive.getSettings.mockResolvedValue(
      settings({ folder: { id: 'f', name: 'Folder', webViewLink: 'javascript:alert(1)' } })
    );
    h.drive.listBackups.mockResolvedValue({
      backups: [backup('aaaaaaaaaa', { webViewLink: 'http://drive.google.com/x' })],
      nextPageToken: null,
    });
    renderPanel();
    await screen.findByRole('button', { name: /^Restore backup from/ });
    expect(screen.queryByRole('link', { name: /Folder/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Open backup/ })).toBeNull();
  });

  it('GDB-009b: Drive links open in a new tab safely', async () => {
    renderPanel();
    const link = await screen.findByRole('link', { name: /Open backup from/ });
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('GDB-010: disables the other actions while a backup runs', async () => {
    let finish: (b: GoogleDriveBackup) => void = () => {};
    h.drive.createBackup.mockReturnValue(new Promise<GoogleDriveBackup>((r) => { finish = r; }));
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Back up to Google Drive' }));
    const restore = await screen.findByRole('button', { name: /^Restore backup from/ });
    expect((restore as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Save schedule' }) as HTMLButtonElement).disabled).toBe(true);
    finish(backup('bbbbbbbbbb'));
    await waitFor(() => expect((restore as HTMLButtonElement).disabled).toBe(false));
  });
});
