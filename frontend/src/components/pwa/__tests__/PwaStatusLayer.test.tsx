/**
 * PwaStatusLayer tests
 *
 * - PSL-001: mounts StorageQuotaWarning (linking to /settings?tab=offline), IOSStorageWarning, and IOSInstallPrompt
 * - PSL-002: opens sync conflicts dialog with role="dialog", aria-modal="true", aria-label="Sync conflicts"
 * - PSL-003: closes sync conflicts dialog on Escape key
 * - PSL-004: the version picker opens above the conflicts panel, not behind it
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import PwaStatusLayer from '../PwaStatusLayer';
import { zIndexOf } from '../../../test/zIndex';

const mockUseSyncConflicts = vi.hoisted(() => vi.fn());
const mockGetStorageUsage = vi.hoisted(() => vi.fn());
const mockGetStorageBreakdown = vi.hoisted(() => vi.fn());

vi.mock('../../../hooks/useSyncConflicts', () => ({
  useSyncConflicts: mockUseSyncConflicts,
}));

vi.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({
    isOnline: true,
    isSlowConnection: false,
    connectionType: 'wifi',
    effectiveType: '4g',
    downlink: 10,
    rtt: 50,
    saveData: false,
    lastChanged: new Date(),
  }),
}));

vi.mock('../../../hooks/useOfflineReady', () => ({
  useTotalPendingChanges: () => 0,
  OFFLINE_SYNC_UPDATE_EVENT: 'offline-sync-update',
  notifyOfflineSyncUpdate: vi.fn(),
}));

vi.mock('../../../hooks/useIOSDetection', () => ({
  useIOSDetection: () => ({
    isIOS: true,
    isSafari: true,
    isStandalone: false,
    isIPadOS: false,
    iosVersion: 17,
    canInstallPWA: true,
  }),
}));

vi.mock('../../../hooks/useStorageEstimate', () => ({
  useStorageEstimate: () => ({
    usage: 45 * 1024 * 1024,
    quota: 50 * 1024 * 1024,
    percentUsed: 90,
    isLow: true,
    isCritical: true,
    isLoading: false,
    isSupported: true,
    error: null,
    usageFormatted: '45 MB',
    quotaFormatted: '50 MB',
    remainingFormatted: '5 MB',
    refresh: vi.fn(),
  }),
}));

vi.mock('../../../services/storageManager.service', () => ({
  default: {
    getStorageUsage: mockGetStorageUsage,
    getStorageBreakdown: mockGetStorageBreakdown,
    clearCategory: vi.fn().mockResolvedValue(undefined),
  },
  formatBytes: (bytes: number) => `${bytes} B`,
}));

const renderLayer = () =>
  render(
    <MemoryRouter>
      <PwaStatusLayer />
    </MemoryRouter>
  );

describe('PwaStatusLayer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetStorageUsage.mockResolvedValue({
      used: 850,
      quota: 1000,
      percentUsed: 85,
      isPersisted: false,
    });
    mockGetStorageBreakdown.mockResolvedValue({
      trips: 100,
      photoThumbnails: 400,
      photoFull: 150,
      mapTiles: 200,
      immichCache: 0,
      videoCache: 0,
      other: 0,
      total: 850,
    });
    mockUseSyncConflicts.mockReturnValue({
      conflicts: [],
      conflictCount: 0,
      hasConflicts: false,
      isResolving: false,
      error: null,
      resolveConflict: vi.fn().mockResolvedValue(undefined),
      resolveAllConflicts: vi.fn().mockResolvedValue(undefined),
      refresh: vi.fn().mockResolvedValue(undefined),
    });
  });

  it('PSL-001: surfaces storage warnings linking to /settings?tab=offline', async () => {
    renderLayer();

    expect(await screen.findByText('Storage running low')).toBeInTheDocument();
    const manageLink = await screen.findByRole('link', { name: /Manage storage/ });
    expect(manageLink).toHaveAttribute('href', '/settings?tab=offline');
  });

  it('PSL-002: opens sync conflicts dialog with proper aria role and label', async () => {
    mockUseSyncConflicts.mockReturnValue({
      conflicts: [
        {
          id: 1,
          entityType: 'ACTIVITY',
          entityId: '42',
          localData: { name: 'Local Activity' },
          serverData: { name: 'Server Activity' },
          localTimestamp: 1000,
          serverTimestamp: 900,
          conflictDetectedAt: 1000,
        },
      ],
      conflictCount: 1,
      hasConflicts: true,
      isResolving: false,
      error: null,
      resolveConflict: vi.fn().mockResolvedValue(undefined),
      resolveAllConflicts: vi.fn().mockResolvedValue(undefined),
      refresh: vi.fn().mockResolvedValue(undefined),
    });

    renderLayer();
    await screen.findByText('Storage running low');

    fireEvent.click(screen.getByRole('button', { name: /1 sync conflict/i }));

    const dialog = screen.getByRole('dialog', { name: 'Sync conflicts' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
  });

  it('PSL-003: closes sync conflicts dialog on Escape key', async () => {
    mockUseSyncConflicts.mockReturnValue({
      conflicts: [
        {
          id: 1,
          entityType: 'ACTIVITY',
          entityId: '42',
          localData: { name: 'Local Activity' },
          serverData: { name: 'Server Activity' },
          localTimestamp: 1000,
          serverTimestamp: 900,
          conflictDetectedAt: 1000,
        },
      ],
      conflictCount: 1,
      hasConflicts: true,
      isResolving: false,
      error: null,
      resolveConflict: vi.fn().mockResolvedValue(undefined),
      resolveAllConflicts: vi.fn().mockResolvedValue(undefined),
      refresh: vi.fn().mockResolvedValue(undefined),
    });

    renderLayer();
    await screen.findByText('Storage running low');

    fireEvent.click(screen.getByRole('button', { name: /1 sync conflict/i }));
    expect(screen.getByRole('dialog', { name: 'Sync conflicts' })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Sync conflicts' })).not.toBeInTheDocument();
  });

  it('PSL-004: opens the version picker above the conflicts panel', async () => {
    mockUseSyncConflicts.mockReturnValue({
      conflicts: [
        {
          id: 1,
          entityType: 'ACTIVITY',
          entityId: '42',
          localData: { name: 'Local Activity' },
          serverData: { name: 'Server Activity' },
          localTimestamp: 1000,
          serverTimestamp: 900,
          conflictDetectedAt: 1000,
        },
      ],
      conflictCount: 1,
      hasConflicts: true,
      isResolving: false,
      error: null,
      resolveConflict: vi.fn().mockResolvedValue(undefined),
      resolveAllConflicts: vi.fn().mockResolvedValue(undefined),
      refresh: vi.fn().mockResolvedValue(undefined),
    });

    renderLayer();
    fireEvent.click(screen.getByRole('button', { name: /1 sync conflict/i }));
    fireEvent.click(screen.getByRole('button', { name: /Local Activity/ }));

    const panel = screen.getByRole('dialog', { name: 'Sync conflicts' });
    const picker = screen.getByRole('dialog', { name: /Choose which version to keep/ });
    expect(zIndexOf(picker)).toBeGreaterThan(zIndexOf(panel));
  });
});
