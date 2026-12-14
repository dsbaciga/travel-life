/**
 * Google Drive Service Tests
 *
 * Test cases:
 * - GDD-001: Folder lookup reuses the saved id, recreates after a 404, and finds it by its marker
 * - GDD-002: Uploads are resumable, tagged with kind and owner, and the session address must be on www.googleapis.com
 * - GDD-003: A file id that is not a Drive id is refused before any request
 * - GDD-004: Downloads and restores refuse a backup over 100 MB, from its size or while streaming
 * - GDD-005: Restore verifies the signature, takes the user lock and releases it
 * - GDD-006: Retention keeps the newest N including the new one, and only lists this owner's scheduled files
 * - GDD-007: Errors and logs never contain the bearer token
 * - GDD-008: Delete moves the file to Trash
 * - GDD-009: A 401 refreshes the token once and retries once
 * - GDD-010: Google's errors map to calm messages and the right status
 * - GDD-011: Backup bookkeeping: failures are recorded (never over auth_expired), a bookkeeping error is not a failed backup, the lock is released
 * - GDD-012: Settings: folder rename, 404 clears the id, automatic backups need Drive and start from now
 * - GDD-013: Download file names are header-safe
 * - GDD-014: The list is not limited to the saved folder
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { Readable } from 'stream';

jest.mock('axios');
jest.mock('../../config/database', () => ({ __esModule: true, default: {} }));
jest.mock('../googleAuth.service', () => ({
  __esModule: true,
  default: { getValidAccessToken: jest.fn(), refreshAccessToken: jest.fn() },
  hasScope: (scopes: string | null, scope: string) => (scopes ?? '').split(/\s+/).includes(scope),
}));
jest.mock('../backup.service', () => ({ __esModule: true, default: { createBackup: jest.fn() } }));
jest.mock('../restore.service', () => ({ __esModule: true, default: { restoreFromBackup: jest.fn() } }));
jest.mock('../backupIntegrity.service', () => ({
  __esModule: true,
  signBackup: (data: object) => ({ ...data, integrity: { algorithm: 'hmac-sha256', signature: 'ab' } }),
  verifyAndParseBackup: jest.fn(),
}));
jest.mock('../_shared/userSettings', () => ({
  getUserIntegrations: jest.fn(),
  updateUserIntegrations: jest.fn(),
  updateUserIntegrationsIf: jest.fn(),
}));
jest.mock('../_shared/timezoneResolution', () => ({
  getUserTimezone: jest.fn(),
  resolveTimezone: (...zones: Array<string | null | undefined>) => zones.find(Boolean) ?? 'UTC',
}));
jest.mock('../../config/logger', () => ({
  __esModule: true,
  default: { warn: jest.fn(), error: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

import axios from 'axios';
import logger from '../../config/logger';
import googleAuthService from '../googleAuth.service';
import backupService from '../backup.service';
import restoreService from '../restore.service';
import { verifyAndParseBackup } from '../backupIntegrity.service';
import { getUserIntegrations, updateUserIntegrations, updateUserIntegrationsIf } from '../_shared/userSettings';
import { getUserTimezone } from '../_shared/timezoneResolution';
import googleDriveService, { ownerTag, safeDownloadName } from '../googleDrive.service';
import { AppError } from '../../errors/errors';
import { GOOGLE_SCOPES } from '../../types/googleAuth.types';

const mockedAxios = axios as jest.Mocked<typeof axios>;
const mockedAuth = googleAuthService as jest.Mocked<typeof googleAuthService>;
const mockedGet = getUserIntegrations as jest.MockedFunction<typeof getUserIntegrations>;
const mockedUpdate = updateUserIntegrations as jest.MockedFunction<typeof updateUserIntegrations>;
const mockedUpdateIf = updateUserIntegrationsIf as jest.MockedFunction<typeof updateUserIntegrationsIf>;
const mockedCreateBackup = backupService.createBackup as jest.MockedFunction<typeof backupService.createBackup>;
const mockedRestore = restoreService.restoreFromBackup as jest.MockedFunction<typeof restoreService.restoreFromBackup>;
const mockedVerify = verifyAndParseBackup as jest.MockedFunction<typeof verifyAndParseBackup>;
const mockedRequest = mockedAxios.request as jest.MockedFunction<typeof axios.request>;

const TOKEN = 'ya29.super-secret-bearer';
const FILE_ID = 'file_ID_1234567890';
const FOLDER_ID = 'folder_ID_123456';

function integrations(overrides: Record<string, unknown> = {}) {
  return {
    userId: 1,
    googleOAuthClientId: 'cid',
    googleOAuthClientSecret: 'secret',
    googleOAuthRefreshToken: 'refresh',
    googleOAuthGrantedScopes: GOOGLE_SCOPES.drive,
    googleOAuthAccountEmail: 'me@example.com',
    googleDriveFolderId: FOLDER_ID,
    googleDriveFolderName: 'Travel Life Backups',
    googleDriveAutoBackupEnabled: false,
    googleDriveBackupFrequency: 'daily',
    googleDriveBackupHour: 3,
    googleDriveBackupDayOfWeek: 0,
    googleDriveRetentionCount: 3,
    googleDriveLastBackupAt: null,
    googleDriveLastBackupStatus: null,
    googleDriveLastBackupError: null,
    googleDriveLastScheduledAt: null,
    ...overrides,
  };
}

function googleError(status: number, data: unknown) {
  // Like axios: the error carries the whole request config, bearer token included.
  return Object.assign(new Error(`Request failed with status code ${status} ${TOKEN}`), {
    isAxiosError: true,
    config: { headers: { Authorization: `Bearer ${TOKEN}` } },
    response: { status, data },
  });
}

function driveError(status: number, reason: string, apiStatus?: string) {
  return googleError(status, { error: { code: status, errors: [{ reason }], status: apiStatus } });
}

type Sent = { method?: string; url?: string; params?: Record<string, unknown>; data?: unknown; headers?: Record<string, string>; maxRedirects?: number; maxBodyLength?: number; responseType?: string };

function calls(method: string): Sent[] {
  return (mockedRequest.mock.calls.map((c) => c[0]) as Sent[]).filter((c) => c.method === method);
}

const bigStreamSize = 60 * 1024 * 1024;

describe('googleDriveService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockedAuth.getValidAccessToken.mockResolvedValue(TOKEN);
    mockedAuth.refreshAccessToken.mockResolvedValue('refreshed-token');
    mockedGet.mockResolvedValue(integrations() as never);
    mockedUpdate.mockResolvedValue({} as never);
    (getUserTimezone as jest.Mock).mockResolvedValue('Europe/Paris' as never);
    mockedUpdateIf.mockResolvedValue(true);
    mockedCreateBackup.mockResolvedValue({ version: '1.12.0', exportDate: '2026-12-13T10:00:00.000Z', trips: [{}, {}] } as never);
  });

  describe('backup run', () => {
    function mockUploadFlow() {
      mockedRequest.mockImplementation((async (cfg: Sent) => {
        if (cfg.method === 'GET' && cfg.url?.endsWith(`/files/${FOLDER_ID}`)) {
          return { data: { id: FOLDER_ID, trashed: false } };
        }
        if (cfg.method === 'POST' && cfg.url?.includes('/upload/drive/v3/files')) {
          return { data: {}, headers: { location: 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=abc' } };
        }
        if (cfg.method === 'PUT') {
          return { data: { id: 'new_file_123456', name: 'x.json', size: '10', createdTime: '2026-12-13T10:00:00Z', appProperties: { backupKind: 'manual' } } };
        }
        return { data: {} };
      }) as never);
    }

    it('GDD-002: uploads resumably with owner and kind tags, and sends no bearer token to the session address', async () => {
      mockUploadFlow();
      const result = await googleDriveService.runBackup(1, 'manual');

      expect(result.id).toBe('new_file_123456');
      const start = calls('POST')[0];
      expect(start.params).toMatchObject({ uploadType: 'resumable' });
      const meta = start.data as { parents: string[]; appProperties: Record<string, string> };
      expect(meta.parents).toEqual([FOLDER_ID]);
      expect(meta.appProperties).toMatchObject({ app: 'travel-life', backupKind: 'manual', backupVersion: '1.12.0', tripCount: '2' });
      expect(meta.appProperties.owner).toMatch(/^[0-9a-f]{32}$/);
      expect(meta.appProperties.owner).toBe(ownerTag(1));
      expect(ownerTag(2)).not.toBe(ownerTag(1));

      const put = calls('PUT')[0];
      expect(put.url).toBe('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=abc');
      expect(put.maxRedirects).toBe(0);
      expect(put.maxBodyLength).toBe(Infinity);
      expect(JSON.stringify(put.headers)).not.toContain(TOKEN);
      expect(start.maxRedirects).toBe(0);
    });

    it('GDD-002b: refuses a session address outside www.googleapis.com and never uploads to it', async () => {
      mockedRequest.mockImplementation((async (cfg: Sent) => {
        if (cfg.method === 'GET') return { data: { id: FOLDER_ID, trashed: false } };
        return { data: {}, headers: { location: 'https://evil.example.com/www.googleapis.com/' } };
      }) as never);
      await expect(googleDriveService.runBackup(1, 'manual')).rejects.toMatchObject({ statusCode: 502 });
      expect(calls('PUT')).toHaveLength(0);
    });

    it('GDD-001: reuses the saved folder', async () => {
      mockUploadFlow();
      await googleDriveService.runBackup(1, 'manual');
      expect(calls('GET').filter((c) => String(c.url).endsWith('/files'))).toHaveLength(0);
      expect(calls('POST').filter((c) => c.url === 'https://www.googleapis.com/drive/v3/files')).toHaveLength(0);
    });

    it('GDD-001b: recreates the folder after a 404', async () => {
      mockedRequest.mockImplementation((async (cfg: Sent) => {
        if (cfg.method === 'GET' && cfg.url?.endsWith(`/files/${FOLDER_ID}`)) throw driveError(404, 'notFound');
        if (cfg.method === 'GET' && cfg.url?.endsWith('/files')) return { data: { files: [] } };
        if (cfg.method === 'POST' && cfg.url === 'https://www.googleapis.com/drive/v3/files') return { data: { id: 'brand_new_folder_1' } };
        if (cfg.method === 'POST') return { data: {}, headers: { location: 'https://www.googleapis.com/upload/x' } };
        return { data: { id: 'new_file_123456' } };
      }) as never);
      await googleDriveService.runBackup(1, 'manual');
      const create = calls('POST').find((c) => c.url === 'https://www.googleapis.com/drive/v3/files');
      expect(create?.data).toMatchObject({ name: 'Travel Life Backups', mimeType: 'application/vnd.google-apps.folder', appProperties: { travelLifeBackupFolder: 'true' } });
      expect(mockedUpdate).toHaveBeenCalledWith(1, { googleDriveFolderId: 'brand_new_folder_1' });
    });

    it('GDD-001c: finds the folder by its marker when no id is saved', async () => {
      mockedGet.mockResolvedValue(integrations({ googleDriveFolderId: null }) as never);
      mockedRequest.mockImplementation((async (cfg: Sent) => {
        if (cfg.method === 'GET') return { data: { files: [{ id: 'found_folder_12345' }] } };
        if (cfg.method === 'POST') return { data: {}, headers: { location: 'https://www.googleapis.com/upload/x' } };
        return { data: { id: 'new_file_123456' } };
      }) as never);
      await googleDriveService.runBackup(1, 'manual');
      const search = calls('GET')[0];
      expect(String(search.params?.q)).toContain("appProperties has { key='travelLifeBackupFolder' and value='true' }");
      expect((calls('POST')[0].data as { parents: string[] }).parents).toEqual(['found_folder_12345']);
    });

    it('GDD-011: records a failure, but never over auth_expired, and releases the lock', async () => {
      mockedRequest.mockRejectedValue(driveError(500, 'backendError'));
      await expect(googleDriveService.runBackup(1, 'manual')).rejects.toMatchObject({ statusCode: 502 });

      const [, where, data] = mockedUpdateIf.mock.calls[0];
      expect(data).toMatchObject({ googleDriveLastBackupStatus: 'failed' });
      expect(JSON.stringify(where)).toContain('auth_expired');
      expect(googleDriveService.isBusy(1)).toBe(false);
      expect((data as { googleDriveLastBackupError: string }).googleDriveLastBackupError).not.toContain(TOKEN);
    });

    it('GDD-011b: Drive scope missing is recorded as a failure with a clear message', async () => {
      mockedAuth.getValidAccessToken.mockRejectedValue(new AppError("Google Drive isn't connected to this Google account. Connect Google Drive in Settings.", 409));
      await expect(googleDriveService.runBackup(1, 'scheduled')).rejects.toMatchObject({ statusCode: 409 });
      expect(mockedUpdateIf.mock.calls[0][2]).toMatchObject({
        googleDriveLastBackupStatus: 'failed',
        googleDriveLastBackupError: expect.stringMatching(/Google Drive isn't connected/),
      });
    });

    it('GDD-011c: a bookkeeping failure after a good upload is not a failed backup', async () => {
      mockUploadFlow();
      mockedUpdate.mockRejectedValue(new Error('db down'));
      const result = await googleDriveService.runBackup(1, 'manual');
      expect(result.id).toBe('new_file_123456');
      expect(mockedUpdateIf).not.toHaveBeenCalled();
      expect(googleDriveService.isBusy(1)).toBe(false);
    });

    it('GDD-011d: scheduled success stamps lastScheduledAt and manual does not; a second run while one is going is a 409', async () => {
      mockUploadFlow();
      const statusWrite = () =>
        mockedUpdate.mock.calls.find((c) => 'googleDriveLastBackupStatus' in (c[1] as object))?.[1] as Record<string, unknown>;

      await googleDriveService.runBackup(1, 'scheduled');
      expect(statusWrite().googleDriveLastScheduledAt).toBeInstanceOf(Date);
      expect(statusWrite().googleDriveLastBackupAt).toBeInstanceOf(Date);

      mockedUpdate.mockClear();
      await googleDriveService.runBackup(1, 'manual');
      expect(statusWrite()).not.toHaveProperty('googleDriveLastScheduledAt');

      let release: () => void = () => undefined;
      mockedCreateBackup.mockImplementation(
        () => new Promise((resolve) => { release = () => resolve({ version: '1.12.0', exportDate: 'x', trips: [] } as never); })
      );
      const first = googleDriveService.runBackup(1, 'manual');
      await new Promise((resolve) => setImmediate(resolve));
      await expect(googleDriveService.runBackup(1, 'manual')).rejects.toMatchObject({ statusCode: 409 });
      release();
      await first.catch(() => undefined);
    });
  });

  describe('retention', () => {
    it('GDD-006: keeps the newest N counting the new file, deletes the rest, only for this owner and kind', async () => {
      const listed = ['new_file_123456', 'newer_000000001', 'old_aaaaaaaaaa', 'old_bbbbbbbbbb', 'old_cccccccccc'].map((id) => ({ id }));
      mockedRequest.mockImplementation((async (cfg: Sent) => {
        if (cfg.method === 'GET') return { data: { files: listed } };
        return { data: {} };
      }) as never);

      const deleted = await googleDriveService.pruneScheduledBackups(1, 3, 'new_file_123456');

      const q = String(calls('GET')[0].params?.q);
      expect(q).toContain("key='backupKind' and value='scheduled'");
      expect(q).toContain(`key='owner' and value='${ownerTag(1)}'`);
      // N=3: the new file and the 2 newest others stay; of the 4 others, the 2 oldest go.
      expect(deleted).toBe(2);
      expect(calls('DELETE').map((c) => c.url)).toEqual([
        'https://www.googleapis.com/drive/v3/files/old_bbbbbbbbbb',
        'https://www.googleapis.com/drive/v3/files/old_cccccccccc',
      ]);
    });

    it('GDD-006b: reads every page, and a failing delete or list never throws', async () => {
      mockedRequest.mockImplementation((async (cfg: Sent) => {
        if (cfg.method === 'GET') {
          return cfg.params?.pageToken
            ? { data: { files: [{ id: 'old_bbbbbbbbbb' }] } }
            : { data: { files: [{ id: 'old_aaaaaaaaaa' }], nextPageToken: 'p2' } };
        }
        throw driveError(500, 'backendError');
      }) as never);
      await expect(googleDriveService.pruneScheduledBackups(1, 1, 'new_file_123456')).resolves.toBe(0);
      expect(calls('DELETE')).toHaveLength(2);

      mockedRequest.mockReset();
      mockedRequest.mockRejectedValue(driveError(500, 'backendError'));
      await expect(googleDriveService.pruneScheduledBackups(1, 1, 'x')).resolves.toBe(0);
    });
  });

  describe('files', () => {
    it('GDD-003: refuses a malformed file id without calling Drive', async () => {
      for (const bad of ['../etc/passwd', 'short', 'a b c d e f g h i j', 'a'.repeat(129)]) {
        await expect(googleDriveService.trashBackup(1, bad)).rejects.toMatchObject({ statusCode: 400 });
        await expect(googleDriveService.downloadBackup(1, bad)).rejects.toMatchObject({ statusCode: 400 });
      }
      expect(mockedRequest).not.toHaveBeenCalled();
    });

    it('GDD-008: delete moves the backup to Trash', async () => {
      mockedRequest.mockResolvedValueOnce({ data: { id: FILE_ID, appProperties: { app: 'travel-life' } } } as never);
      mockedRequest.mockResolvedValueOnce({ data: {} } as never);
      await googleDriveService.trashBackup(1, FILE_ID);
      expect(calls('PATCH')[0]).toMatchObject({ url: `https://www.googleapis.com/drive/v3/files/${FILE_ID}`, data: { trashed: true } });
      expect(calls('DELETE')).toHaveLength(0);
    });

    it('GDD-008b: a file that is not a Travel Life backup, or is trashed, is a 404', async () => {
      mockedRequest.mockResolvedValueOnce({ data: { id: FILE_ID, appProperties: { app: 'something-else' } } } as never);
      await expect(googleDriveService.trashBackup(1, FILE_ID)).rejects.toMatchObject({ statusCode: 404 });
      mockedRequest.mockResolvedValueOnce({ data: { id: FILE_ID, trashed: true, appProperties: { app: 'travel-life' } } } as never);
      await expect(googleDriveService.trashBackup(1, FILE_ID)).rejects.toMatchObject({ statusCode: 404 });
    });

    it('GDD-014: the list is not limited to the saved folder and maps the file fields', async () => {
      mockedRequest.mockResolvedValueOnce({
        data: {
          nextPageToken: 'next',
          files: [
            { id: 'a', name: 'b.json', size: '2048', createdTime: '2026-12-13T10:00:00Z', webViewLink: 'https://drive.google.com/x', appProperties: { backupKind: 'scheduled', backupVersion: '1.12.0', tripCount: '4' } },
            { id: 'c', name: 'd.json', createdTime: '2026-12-12T10:00:00Z', appProperties: {} },
          ],
        },
      } as never);
      const result = await googleDriveService.listBackups(1, 'tok');
      const q = String(calls('GET')[0].params?.q);
      expect(q).toContain("key='app' and value='travel-life'");
      expect(q).not.toContain('parents');
      expect(calls('GET')[0].params?.pageToken).toBe('tok');
      expect(result.nextPageToken).toBe('next');
      expect(result.backups[0]).toMatchObject({ id: 'a', size: 2048, kind: 'scheduled', backupVersion: '1.12.0', tripCount: 4, webViewLink: 'https://drive.google.com/x' });
      expect(result.backups[1]).toMatchObject({ size: null, kind: 'manual', tripCount: null, webViewLink: null });
    });

    it('GDD-013: file names from Drive are header-safe', () => {
      expect(safeDownloadName('travel-life-backup-2026-12-13-101500.json')).toBe('travel-life-backup-2026-12-13-101500.json');
      for (const bad of ['evil"\r\nSet-Cookie: x=1.json', 'a/b.json', 'notjson.txt', '', undefined, '../x.json']) {
        expect(safeDownloadName(bad)).toMatch(/^travel-life-backup-\d{4}-\d{2}-\d{2}\.json$/);
      }
    });
  });

  describe('restore and download', () => {
    const meta = (extra: Record<string, unknown> = {}) => ({
      data: { id: FILE_ID, name: 'b.json', size: '100', appProperties: { app: 'travel-life' }, ...extra },
    });

    it('GDD-005: verifies the signature, restores, and releases the lock', async () => {
      const raw = { version: '1.12.0', integrity: { algorithm: 'hmac-sha256', signature: 'ab' } };
      mockedRequest.mockResolvedValueOnce(meta() as never);
      mockedRequest.mockResolvedValueOnce({ data: Readable.from([Buffer.from(JSON.stringify(raw))]) } as never);
      mockedVerify.mockReturnValue({ version: '1.12.0' } as never);
      mockedRestore.mockResolvedValue({ success: true, message: 'Restored', stats: { tripsImported: 1 } } as never);

      const result = await googleDriveService.restoreBackupFromDrive(1, FILE_ID, { clearExistingData: false });

      expect(mockedVerify).toHaveBeenCalledWith(raw, 1);
      expect(mockedRestore).toHaveBeenCalledWith(1, { version: '1.12.0' }, { clearExistingData: false, importPhotos: true });
      expect(result.message).toBe('Restored');
      expect(googleDriveService.isBusy(1)).toBe(false);
    });

    it('GDD-005b: a failed signature check restores nothing and releases the lock; a non-JSON file is a 400', async () => {
      mockedRequest.mockResolvedValueOnce(meta() as never);
      mockedRequest.mockResolvedValueOnce({ data: Readable.from([Buffer.from('{"a":1}')]) } as never);
      mockedVerify.mockImplementation(() => {
        throw new AppError("This backup didn't pass its integrity check.", 400);
      });
      await expect(googleDriveService.restoreBackupFromDrive(1, FILE_ID)).rejects.toMatchObject({ statusCode: 400 });
      expect(mockedRestore).not.toHaveBeenCalled();
      expect(googleDriveService.isBusy(1)).toBe(false);

      mockedRequest.mockResolvedValueOnce(meta() as never);
      mockedRequest.mockResolvedValueOnce({ data: Readable.from([Buffer.from('not json')]) } as never);
      await expect(googleDriveService.restoreBackupFromDrive(1, FILE_ID)).rejects.toMatchObject({ statusCode: 400 });
    });

    it('GDD-004: refuses a backup over 100 MB from its size, and while streaming', async () => {
      mockedRequest.mockResolvedValueOnce(meta({ size: String(101 * 1024 * 1024) }) as never);
      await expect(googleDriveService.restoreBackupFromDrive(1, FILE_ID)).rejects.toMatchObject({ statusCode: 413 });
      expect(calls('GET')).toHaveLength(1);

      // The size field can be missing or wrong, so the stream itself is capped too.
      mockedRequest.mockResolvedValueOnce(meta({ size: undefined }) as never);
      mockedRequest.mockResolvedValueOnce({ data: Readable.from([Buffer.alloc(bigStreamSize), Buffer.alloc(bigStreamSize)]) } as never);
      await expect(googleDriveService.restoreBackupFromDrive(1, FILE_ID)).rejects.toMatchObject({ statusCode: 413 });
      expect(mockedVerify).not.toHaveBeenCalled();
    });

    it('GDD-005c: a restore started while a backup is running is a 409', async () => {
      let release: () => void = () => undefined;
      mockedCreateBackup.mockImplementation(
        () => new Promise((resolve) => { release = () => resolve({ version: '1.12.0', exportDate: 'x', trips: [] } as never); })
      );
      mockedRequest.mockRejectedValue(driveError(500, 'backendError'));
      const running = googleDriveService.runBackup(1, 'manual').catch(() => undefined);
      await new Promise((resolve) => setImmediate(resolve));
      await expect(googleDriveService.restoreBackupFromDrive(1, FILE_ID)).rejects.toMatchObject({ statusCode: 409 });
      release();
      await running;
    });

    it('GDD-004b: a download streams the backup with a safe name', async () => {
      mockedRequest.mockResolvedValueOnce(meta({ name: 'travel-life-backup-2026-12-13-101500.json' }) as never);
      mockedRequest.mockResolvedValueOnce({ data: Readable.from([Buffer.from('{"ok":true}')]) } as never);
      const { stream, fileName } = await googleDriveService.downloadBackup(1, FILE_ID);
      const chunks: Buffer[] = [];
      for await (const chunk of stream) chunks.push(chunk as Buffer);
      expect(Buffer.concat(chunks).toString()).toBe('{"ok":true}');
      expect(fileName).toBe('travel-life-backup-2026-12-13-101500.json');
      expect(calls('GET')[1]).toMatchObject({ responseType: 'stream', maxRedirects: 0 });
    });
  });

  describe('errors', () => {
    it('GDD-009: a 401 refreshes the token once and retries once', async () => {
      mockedRequest.mockRejectedValueOnce(googleError(401, { error: { code: 401, status: 'UNAUTHENTICATED' } }));
      mockedRequest.mockResolvedValueOnce({ data: { files: [] } } as never);
      await googleDriveService.listBackups(1);
      expect(mockedAuth.refreshAccessToken).toHaveBeenCalledTimes(1);
      expect(mockedRequest).toHaveBeenCalledTimes(2);
      expect((mockedRequest.mock.calls[1][0].headers as Record<string, string>).Authorization).toBe('Bearer refreshed-token');
    });

    it('GDD-009b: a second 401 answers 409, not 401, and does not loop', async () => {
      mockedRequest.mockRejectedValue(googleError(401, {}));
      await expect(googleDriveService.listBackups(1)).rejects.toMatchObject({ statusCode: 409 });
      expect(mockedRequest).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['quota', driveError(403, 'storageQuotaExceeded'), 507, /storage is full/],
      ['429', googleError(429, {}), 503, /busy/],
      ['user rate limit', driveError(403, 'userRateLimitExceeded'), 503, /busy/],
      ['api off', driveError(403, 'accessNotConfigured'), 400, /API is off/],
      ['service disabled', googleError(403, { error: { code: 403, status: 'PERMISSION_DENIED', details: [{ reason: 'SERVICE_DISABLED' }] } }), 400, /API is off/],
      ['timeout', Object.assign(new Error('timeout'), { code: 'ECONNABORTED', config: { headers: { Authorization: `Bearer ${TOKEN}` } } }), 502, /Couldn't reach Google Drive/],
      ['500', driveError(500, 'backendError'), 502, /Couldn't reach Google Drive/],
    ])('GDD-010: maps %s', async (_name, error, status, message) => {
      mockedRequest.mockRejectedValue(error);
      await expect(googleDriveService.listBackups(1)).rejects.toMatchObject({ statusCode: status, message: expect.stringMatching(message) });
    });

    it('GDD-010b: a 404 on a backup says it may have been deleted; the error body of a stream is read', async () => {
      mockedRequest.mockResolvedValueOnce({ data: { id: FILE_ID, appProperties: { app: 'travel-life' } } } as never);
      const body = Readable.from([Buffer.from(JSON.stringify({ error: { code: 403, errors: [{ reason: 'storageQuotaExceeded' }] } }))]);
      mockedRequest.mockRejectedValueOnce(googleError(403, body));
      await expect(googleDriveService.downloadBackup(1, FILE_ID)).rejects.toMatchObject({ statusCode: 507 });

      mockedRequest.mockRejectedValueOnce(driveError(404, 'notFound'));
      await expect(googleDriveService.downloadBackup(1, FILE_ID)).rejects.toMatchObject({
        statusCode: 404,
        message: expect.stringMatching(/may have been deleted/),
      });
    });

    it('GDD-007: neither thrown errors nor log lines contain the bearer token', async () => {
      mockedRequest.mockRejectedValue(driveError(500, 'backendError'));
      const error = await googleDriveService.listBackups(1).catch((e) => e);
      expect(JSON.stringify({ message: error.message, cause: error.cause })).not.toContain(TOKEN);
      const logged = JSON.stringify([
        ...(logger.warn as jest.Mock).mock.calls,
        ...(logger.error as jest.Mock).mock.calls,
      ]);
      expect(logged).not.toContain(TOKEN);
      expect(logged).toContain('status=500');
    });
  });

  describe('settings', () => {
    it('GDD-012: turning automatic backups on needs Drive connected and starts the schedule from now', async () => {
      mockedGet.mockResolvedValue(integrations({ googleOAuthGrantedScopes: GOOGLE_SCOPES.photos }) as never);
      await expect(googleDriveService.updateSettings(1, { autoBackupEnabled: true })).rejects.toMatchObject({ statusCode: 409 });

      mockedGet.mockResolvedValue(integrations() as never);
      await googleDriveService.updateSettings(1, { autoBackupEnabled: true, hour: 5 });
      const data = mockedUpdate.mock.calls[0][1] as Record<string, unknown>;
      expect(data.googleDriveAutoBackupEnabled).toBe(true);
      expect(data.googleDriveLastScheduledAt).toBeInstanceOf(Date);
      expect(data.googleDriveBackupHour).toBe(5);
    });

    it('GDD-012b: other settings save without Drive; already-on does not restamp', async () => {
      mockedGet.mockResolvedValue(integrations({ googleOAuthRefreshToken: null, googleDriveAutoBackupEnabled: true }) as never);
      await googleDriveService.updateSettings(1, { autoBackupEnabled: true, retentionCount: 20, frequency: 'weekly', dayOfWeek: 2 });
      const data = mockedUpdate.mock.calls[0][1] as Record<string, unknown>;
      expect(data).toEqual({ googleDriveAutoBackupEnabled: true, googleDriveRetentionCount: 20, googleDriveBackupFrequency: 'weekly', googleDriveBackupDayOfWeek: 2 });
      expect(mockedRequest).not.toHaveBeenCalled();
    });

    it('GDD-012c: renaming renames the folder in Drive; a 404 clears the id instead of failing', async () => {
      mockedRequest.mockResolvedValueOnce({ data: {} } as never);
      await googleDriveService.updateSettings(1, { folderName: 'My backups' });
      expect(calls('PATCH')[0]).toMatchObject({ url: `https://www.googleapis.com/drive/v3/files/${FOLDER_ID}`, data: { name: 'My backups' } });
      expect(mockedUpdate.mock.calls[0][1]).toEqual({ googleDriveFolderName: 'My backups' });

      mockedUpdate.mockClear();
      mockedRequest.mockRejectedValueOnce(driveError(404, 'notFound'));
      await googleDriveService.updateSettings(1, { folderName: 'Other' });
      expect(mockedUpdate.mock.calls[0][1]).toEqual({ googleDriveFolderName: 'Other', googleDriveFolderId: null });
    });

    it('GDD-012d: with no folder yet the name is only saved; an existing folder cannot be renamed offline', async () => {
      mockedGet.mockResolvedValue(integrations({ googleDriveFolderId: null }) as never);
      await googleDriveService.updateSettings(1, { folderName: 'Plain' });
      expect(mockedUpdate).toHaveBeenCalledTimes(1);

      mockedGet.mockResolvedValue(integrations({ googleOAuthRefreshToken: null }) as never);
      await expect(googleDriveService.updateSettings(1, { folderName: 'Plain 2' })).rejects.toMatchObject({
        statusCode: 409,
      });
      expect(mockedRequest).not.toHaveBeenCalled();
      expect(mockedUpdate).toHaveBeenCalledTimes(1);
    });

    it('GDD-012e: settings report the schedule timezone and a folder link built without calling Drive', async () => {
      const settings = await googleDriveService.getSettings(1);
      expect(settings).toMatchObject({
        configured: true,
        connected: true,
        authExpired: false,
        timezone: 'Europe/Paris',
        folder: { id: FOLDER_ID, name: 'Travel Life Backups', webViewLink: `https://drive.google.com/drive/folders/${FOLDER_ID}` },
      });
      expect(mockedRequest).not.toHaveBeenCalled();
    });
  });
});
