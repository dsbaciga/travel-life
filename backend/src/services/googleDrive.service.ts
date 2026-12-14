import crypto from 'crypto';
import { Readable, Transform } from 'stream';
import { pipeline } from 'stream/promises';
import axios, { type AxiosRequestConfig, type AxiosResponse } from 'axios';
import config from '../config';
import logger from '../config/logger';
import { AppError } from '../errors/errors';
import backupService from './backup.service';
import { signBackup, verifyAndParseBackup } from './backupIntegrity.service';
import googleAuthService, { hasScope } from './googleAuth.service';
import restoreService from './restore.service';
import { isValidTimezone } from './_shared/bulkImportRows';
import { describeGoogleError, formatGoogleError, type GoogleErrorInfo } from './_shared/googleApiError';
import { getUserTimezone, resolveTimezone } from './_shared/timezoneResolution';
import { getUserIntegrations, updateUserIntegrations, updateUserIntegrationsIf } from './_shared/userSettings';
import { BACKUP_VERSION, RestoreOptionsSchema, type RestoreOptions } from '../types/backup.types';
import { GOOGLE_SCOPES } from '../types/googleAuth.types';
import type {
  GoogleDriveBackup,
  GoogleDriveBackupFrequency,
  GoogleDriveBackupKind,
  GoogleDriveBackupStatus,
  GoogleDriveSettings,
  UpdateGoogleDriveSettingsInput,
} from '../types/googleDrive.types';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const FOLDER_MARKER_KEY = 'travelLifeBackupFolder';
const APP_TAG = 'travel-life';
const FILE_FIELDS = 'id,name,size,createdTime,webViewLink,appProperties';

/** Restore reads a whole backup into memory, so nothing bigger is uploaded or read back. */
export const MAX_BACKUP_BYTES = 100 * 1024 * 1024;
const API_TIMEOUT_MS = 30_000;
const TRANSFER_TIMEOUT_MS = 10 * 60 * 1000;
const FILE_ID_PATTERN = /^[A-Za-z0-9_-]{10,128}$/;
const SAFE_DOWNLOAD_NAME = /^[A-Za-z0-9][A-Za-z0-9._ -]{0,119}$/;
const MAX_PRUNE_PAGES = 20;

const BUSY_MESSAGE = 'A backup or restore is already running. Wait for it to finish and try again.';
const GENERIC_FAILURE = "Couldn't back up to Google Drive. Try again in a moment.";
const BACKUP_NOT_FOUND = "We couldn't find that backup in Google Drive. It may have been deleted.";

const RATE_LIMIT_REASONS = ['userRateLimitExceeded', 'rateLimitExceeded', 'dailyLimitExceeded'];

/** One backup or restore per user at a time, whether it was started by hand or by the schedule. */
const inFlightBackups = new Set<number>();

interface DriveFile {
  id: string;
  name?: string;
  size?: string;
  createdTime?: string;
  webViewLink?: string;
  trashed?: boolean;
  appProperties?: Record<string, string>;
}

interface DriveFileList {
  nextPageToken?: string;
  files?: DriveFile[];
}

function isNotFound(error: unknown): boolean {
  return error instanceof AppError && error.statusCode === 404;
}

function mapDriveError(info: GoogleErrorInfo, notFoundMessage?: string): AppError {
  const { status, reasons } = info;
  if (status === 401) {
    return new AppError('Google Drive access expired. Reconnect your Google account in Settings.', 409);
  }
  if (status === 403 && reasons.includes('storageQuotaExceeded')) {
    return new AppError('Your Google Drive storage is full. Free up space and try again.', 507);
  }
  if (status === 404 && notFoundMessage) {
    return new AppError(notFoundMessage, 404);
  }
  if (status === 429 || (status === 403 && reasons.some((reason) => RATE_LIMIT_REASONS.includes(reason)))) {
    // Not 429: the web client repeats those on its own.
    return new AppError('Google Drive is busy. Wait a few minutes and try again.', 503);
  }
  if (status === 403 && (reasons.includes('accessNotConfigured') || reasons.includes('SERVICE_DISABLED'))) {
    return new AppError(
      'The Google Drive API is off in your Google Cloud project. Turn it on, wait a few minutes and try again.',
      400
    );
  }
  return new AppError("Couldn't reach Google Drive. Try again in a moment.", 502);
}

async function toDriveError(error: unknown, notFoundMessage?: string): Promise<AppError> {
  if (error instanceof AppError) return error;
  const info = await describeGoogleError(error);
  logger.warn(`[GoogleDrive] Request failed: ${formatGoogleError(info)}`);
  return mapDriveError(info, notFoundMessage);
}

/**
 * One authorised Drive call. Redirects are never followed with the bearer token attached, a 401 is
 * answered with one token refresh and one retry, and failures become user-facing AppErrors that
 * carry nothing from the request (the axios error holds the token).
 */
async function driveRequest<T>(
  userId: number,
  request: AxiosRequestConfig,
  notFoundMessage?: string
): Promise<AxiosResponse<T>> {
  let token = await googleAuthService.getValidAccessToken(userId, 'drive');
  for (let attempt = 0; ; attempt++) {
    try {
      return await axios.request<T>({
        maxRedirects: 0,
        timeout: API_TIMEOUT_MS,
        ...request,
        headers: { ...request.headers, Authorization: `Bearer ${token}` },
      });
    } catch (error) {
      if (!(error instanceof AppError) && attempt === 0) {
        const info = await describeGoogleError(error);
        if (info.status === 401) {
          token = await googleAuthService.refreshAccessToken(userId);
          continue;
        }
        logger.warn(`[GoogleDrive] Request failed: ${formatGoogleError(info)}`);
        throw mapDriveError(info, notFoundMessage);
      }
      throw await toDriveError(error, notFoundMessage);
    }
  }
}

function assertFileId(fileId: string): void {
  if (!FILE_ID_PATTERN.test(fileId)) {
    throw new AppError("That backup link isn't valid.", 400);
  }
}

/**
 * Tags a backup with its owner so retention never touches another account's files, which can share
 * one Google account (or one OAuth client, as a dev and a production server do). Keyed with
 * JWT_SECRET and prefixed so it can never equal a backup signature.
 */
export function ownerTag(userId: number): string {
  return crypto
    .createHmac('sha256', config.jwt.secret)
    .update(`travel-life:google-drive-owner:${userId}`)
    .digest('hex')
    .slice(0, 32);
}

/** The zone a user's schedule runs in: their setting, or UTC when it is unset or not a real zone. */
export function scheduleTimezone(userTimezone: string | null | undefined): string {
  const zone = resolveTimezone(userTimezone);
  return isValidTimezone(zone) ? zone : 'UTC';
}

function folderLink(folderId: string | null): string | null {
  return folderId ? `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}` : null;
}

function toBackup(file: DriveFile): GoogleDriveBackup {
  const props = file.appProperties ?? {};
  const size = file.size !== undefined ? Number(file.size) : NaN;
  const tripCount = props.tripCount !== undefined ? Number(props.tripCount) : NaN;
  return {
    id: file.id,
    name: file.name ?? 'Travel Life backup',
    size: Number.isFinite(size) ? size : null,
    createdTime: file.createdTime ?? new Date(0).toISOString(),
    webViewLink: file.webViewLink ?? null,
    kind: props.backupKind === 'scheduled' ? 'scheduled' : 'manual',
    backupVersion: props.backupVersion ?? null,
    tripCount: Number.isFinite(tripCount) ? tripCount : null,
  };
}

/** A name safe for Content-Disposition; Drive file names are not trusted. */
export function safeDownloadName(name: string | undefined): string {
  if (name && SAFE_DOWNLOAD_NAME.test(name) && name.toLowerCase().endsWith('.json')) return name;
  return `travel-life-backup-${new Date().toISOString().slice(0, 10)}.json`;
}

function backupFileName(now: Date): string {
  const stamp = now.toISOString().slice(0, 19).replace('T', '-').replace(/:/g, '');
  return `travel-life-backup-${stamp}.json`;
}

function capBytes(maxBytes: number): Transform {
  let seen = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      seen += chunk.length;
      if (seen > maxBytes) {
        callback(new AppError('That backup is over 100 MB, which is more than Travel Life can read back.', 413));
      } else {
        callback(null, chunk);
      }
    },
  });
}

function isConnected(integrations: { googleOAuthRefreshToken: string | null; googleOAuthGrantedScopes: string | null }) {
  return Boolean(
    integrations.googleOAuthRefreshToken && hasScope(integrations.googleOAuthGrantedScopes, GOOGLE_SCOPES.drive)
  );
}

class GoogleDriveService {
  isBusy(userId: number): boolean {
    return inFlightBackups.has(userId);
  }

  // ---------------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------------

  async getSettings(userId: number): Promise<GoogleDriveSettings> {
    const integrations = await getUserIntegrations(userId);
    const timezone = scheduleTimezone(await getUserTimezone(userId));
    return {
      configured: Boolean(integrations.googleOAuthClientId && integrations.googleOAuthClientSecret),
      connected: isConnected(integrations),
      authExpired: integrations.googleDriveLastBackupStatus === 'auth_expired',
      accountEmail: integrations.googleOAuthAccountEmail,
      folder: {
        id: integrations.googleDriveFolderId,
        name: integrations.googleDriveFolderName,
        webViewLink: folderLink(integrations.googleDriveFolderId),
      },
      autoBackupEnabled: integrations.googleDriveAutoBackupEnabled,
      frequency: integrations.googleDriveBackupFrequency as GoogleDriveBackupFrequency,
      hour: integrations.googleDriveBackupHour,
      dayOfWeek: integrations.googleDriveBackupDayOfWeek,
      retentionCount: integrations.googleDriveRetentionCount,
      timezone,
      lastBackupAt: integrations.googleDriveLastBackupAt?.toISOString() ?? null,
      lastBackupStatus: integrations.googleDriveLastBackupStatus as GoogleDriveBackupStatus | null,
      lastBackupError: integrations.googleDriveLastBackupError,
    };
  }

  async updateSettings(userId: number, input: UpdateGoogleDriveSettingsInput): Promise<GoogleDriveSettings> {
    const current = await getUserIntegrations(userId);
    const data: Parameters<typeof updateUserIntegrations>[1] = {};

    if (input.folderName !== undefined && input.folderName !== current.googleDriveFolderName) {
      // Rename the real folder too, when there is one to rename. Saving other settings never needs Drive.
      if (current.googleDriveFolderId && isConnected(current)) {
        try {
          await driveRequest(
            userId,
            {
              method: 'PATCH',
              url: `${DRIVE_API}/files/${encodeURIComponent(current.googleDriveFolderId)}`,
              params: { fields: 'id' },
              data: { name: input.folderName },
            },
            'folder not found'
          );
        } catch (error) {
          if (!isNotFound(error)) throw error;
          // The folder is gone; the next backup makes a new one under the new name.
          data.googleDriveFolderId = null;
        }
      }
      data.googleDriveFolderName = input.folderName;
    }

    if (input.autoBackupEnabled !== undefined) {
      if (input.autoBackupEnabled && !current.googleDriveAutoBackupEnabled) {
        if (!isConnected(current)) {
          throw new AppError('Connect Google Drive before turning on automatic backups.', 409);
        }
        // Switching on starts the schedule from now instead of backing up straight away.
        data.googleDriveLastScheduledAt = new Date();
      }
      data.googleDriveAutoBackupEnabled = input.autoBackupEnabled;
    }
    if (input.frequency !== undefined) data.googleDriveBackupFrequency = input.frequency;
    if (input.hour !== undefined) data.googleDriveBackupHour = input.hour;
    if (input.dayOfWeek !== undefined) data.googleDriveBackupDayOfWeek = input.dayOfWeek;
    if (input.retentionCount !== undefined) data.googleDriveRetentionCount = input.retentionCount;

    if (Object.keys(data).length > 0) {
      await updateUserIntegrations(userId, data);
    }
    return this.getSettings(userId);
  }

  // ---------------------------------------------------------------------------
  // Folder
  // ---------------------------------------------------------------------------

  private async ensureFolder(
    userId: number,
    folderId: string | null,
    folderName: string
  ): Promise<string> {
    if (folderId) {
      try {
        const response = await driveRequest<DriveFile>(
          userId,
          {
            method: 'GET',
            url: `${DRIVE_API}/files/${encodeURIComponent(folderId)}`,
            params: { fields: 'id,trashed' },
          },
          'folder not found'
        );
        if (!response.data.trashed) return folderId;
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
    }

    // A rebuilt server has no folder id: look for the folder by its marker before making a new one.
    const search = await driveRequest<DriveFileList>(userId, {
      method: 'GET',
      url: `${DRIVE_API}/files`,
      params: {
        q: `mimeType='${FOLDER_MIME}' and trashed=false and appProperties has { key='${FOLDER_MARKER_KEY}' and value='true' }`,
        orderBy: 'createdTime',
        pageSize: 1,
        fields: 'files(id)',
        spaces: 'drive',
      },
    });
    let foundId = search.data.files?.[0]?.id;

    if (!foundId) {
      const created = await driveRequest<DriveFile>(userId, {
        method: 'POST',
        url: `${DRIVE_API}/files`,
        params: { fields: 'id' },
        data: { name: folderName, mimeType: FOLDER_MIME, appProperties: { [FOLDER_MARKER_KEY]: 'true' } },
      });
      foundId = created.data.id;
    }

    try {
      await updateUserIntegrations(userId, { googleDriveFolderId: foundId });
    } catch (error) {
      logger.warn(
        `[GoogleDrive] Couldn't save the folder id for user ${userId}: ${error instanceof Error ? error.name : 'unknown error'}`
      );
    }
    return foundId;
  }

  // ---------------------------------------------------------------------------
  // Upload
  // ---------------------------------------------------------------------------

  private async uploadBackupFile(
    userId: number,
    folderId: string,
    name: string,
    content: Buffer,
    appProperties: Record<string, string>
  ): Promise<DriveFile> {
    const start = await driveRequest<unknown>(userId, {
      method: 'POST',
      url: `${DRIVE_UPLOAD_API}/files`,
      params: { uploadType: 'resumable', fields: FILE_FIELDS },
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'application/json',
        'X-Upload-Content-Length': String(content.length),
      },
      data: { name, parents: [folderId], mimeType: 'application/json', appProperties },
    });

    const location = start.headers?.location;
    let sessionUrl: URL;
    try {
      sessionUrl = new URL(typeof location === 'string' ? location : '');
    } catch {
      throw new AppError("Couldn't reach Google Drive. Try again in a moment.", 502);
    }
    if (sessionUrl.protocol !== 'https:' || sessionUrl.hostname !== 'www.googleapis.com' || sessionUrl.port !== '') {
      logger.warn('[GoogleDrive] Refused an upload address outside www.googleapis.com');
      throw new AppError("Couldn't reach Google Drive. Try again in a moment.", 502);
    }

    try {
      // The session address is the credential, so no bearer token goes with it.
      const response = await axios.request<DriveFile>({
        method: 'PUT',
        url: sessionUrl.toString(),
        data: content,
        headers: { 'Content-Type': 'application/json', 'Content-Length': String(content.length) },
        maxRedirects: 0,
        maxBodyLength: Infinity,
        maxContentLength: 10 * 1024 * 1024,
        timeout: TRANSFER_TIMEOUT_MS,
      });
      return response.data;
    } catch (error) {
      throw await toDriveError(error);
    }
  }

  // ---------------------------------------------------------------------------
  // Backup
  // ---------------------------------------------------------------------------

  /**
   * Create a signed backup and put it in the user's Drive folder. Manual runs answer a busy
   * user with 409; the scheduler checks {@link isBusy} first. A failure is recorded on the user's
   * integration row, but a bookkeeping problem after a good upload never turns it into one.
   */
  async runBackup(userId: number, kind: GoogleDriveBackupKind): Promise<GoogleDriveBackup> {
    if (inFlightBackups.has(userId)) {
      throw new AppError(BUSY_MESSAGE, 409);
    }
    inFlightBackups.add(userId);
    try {
      let file: DriveFile;
      let retentionCount: number;
      try {
        // Fails fast with a clear message when Drive is not connected, before the backup is built.
        await googleAuthService.getValidAccessToken(userId, 'drive');
        const integrations = await getUserIntegrations(userId);
        retentionCount = integrations.googleDriveRetentionCount;

        const backupData = await backupService.createBackup(userId);
        const content = Buffer.from(JSON.stringify(signBackup(backupData)), 'utf8');
        if (content.length > MAX_BACKUP_BYTES) {
          throw new AppError(
            'Your backup is over 100 MB, which is more than Travel Life can restore from Google Drive.',
            413
          );
        }

        const folderId = await this.ensureFolder(
          userId,
          integrations.googleDriveFolderId,
          integrations.googleDriveFolderName
        );
        file = await this.uploadBackupFile(userId, folderId, backupFileName(new Date()), content, {
          app: APP_TAG,
          backupVersion: BACKUP_VERSION,
          backupKind: kind,
          exportedAt: backupData.exportDate,
          tripCount: String(backupData.trips.length),
          owner: ownerTag(userId),
        });
      } catch (error) {
        const message = error instanceof AppError ? error.message : GENERIC_FAILURE;
        await this.recordFailure(userId, message);
        throw error instanceof AppError ? error : new AppError(GENERIC_FAILURE, 502, { cause: error });
      }

      const now = new Date();
      try {
        await updateUserIntegrations(userId, {
          googleDriveLastBackupAt: now,
          googleDriveLastBackupStatus: 'success',
          googleDriveLastBackupError: null,
          ...(kind === 'scheduled' ? { googleDriveLastScheduledAt: now } : {}),
        });
      } catch (error) {
        logger.error(
          `[GoogleDrive] Backup for user ${userId} was uploaded but its status wasn't saved: ${
            error instanceof Error ? error.name : 'unknown error'
          }`
        );
      }

      if (kind === 'scheduled') {
        await this.pruneScheduledBackups(userId, retentionCount, file.id);
      }
      return toBackup(file);
    } finally {
      inFlightBackups.delete(userId);
    }
  }

  private async recordFailure(userId: number, message: string): Promise<void> {
    try {
      // An expired connection is a different problem from a failed run; keep saying so.
      await updateUserIntegrationsIf(
        userId,
        {
          OR: [{ googleDriveLastBackupStatus: null }, { googleDriveLastBackupStatus: { not: 'auth_expired' } }],
        },
        { googleDriveLastBackupStatus: 'failed', googleDriveLastBackupError: message }
      );
    } catch (error) {
      logger.error(
        `[GoogleDrive] Couldn't record the backup failure for user ${userId}: ${
          error instanceof Error ? error.name : 'unknown error'
        }`
      );
    }
  }

  /**
   * Permanently delete this user's automatic backups beyond the newest `retentionCount`, counting
   * the one just uploaded. Manual backups and other owners' files are never listed. Never throws:
   * a failed prune must not fail the backup.
   * @returns how many files were deleted
   */
  async pruneScheduledBackups(userId: number, retentionCount: number, justUploadedId: string): Promise<number> {
    try {
      const others: DriveFile[] = [];
      let pageToken: string | undefined;
      for (let page = 0; page < MAX_PRUNE_PAGES; page++) {
        const response = await driveRequest<DriveFileList>(userId, {
          method: 'GET',
          url: `${DRIVE_API}/files`,
          params: {
            q:
              `trashed=false and appProperties has { key='app' and value='${APP_TAG}' }` +
              ` and appProperties has { key='backupKind' and value='scheduled' }` +
              ` and appProperties has { key='owner' and value='${ownerTag(userId)}' }`,
            orderBy: 'createdTime desc',
            pageSize: 100,
            fields: 'nextPageToken,files(id)',
            spaces: 'drive',
            ...(pageToken ? { pageToken } : {}),
          },
        });
        others.push(...(response.data.files ?? []).filter((file) => file.id !== justUploadedId));
        pageToken = response.data.nextPageToken;
        if (!pageToken) break;
      }

      const excess = others.slice(Math.max(0, retentionCount - 1));
      let deleted = 0;
      for (const file of excess) {
        try {
          await driveRequest<unknown>(userId, {
            method: 'DELETE',
            url: `${DRIVE_API}/files/${encodeURIComponent(file.id)}`,
          });
          deleted++;
        } catch {
          // Already logged; the next scheduled run tries again.
        }
      }
      return deleted;
    } catch {
      return 0;
    }
  }

  // ---------------------------------------------------------------------------
  // List, download, restore, trash
  // ---------------------------------------------------------------------------

  async listBackups(
    userId: number,
    pageToken?: string
  ): Promise<{ backups: GoogleDriveBackup[]; nextPageToken: string | null }> {
    // Not limited to the saved folder: a rebuilt server has no folder id, and that is when this matters.
    const response = await driveRequest<DriveFileList>(userId, {
      method: 'GET',
      url: `${DRIVE_API}/files`,
      params: {
        q: `trashed=false and appProperties has { key='app' and value='${APP_TAG}' }`,
        orderBy: 'createdTime desc',
        pageSize: 50,
        fields: `nextPageToken,files(${FILE_FIELDS})`,
        spaces: 'drive',
        ...(pageToken ? { pageToken } : {}),
      },
    });
    return {
      backups: (response.data.files ?? []).map(toBackup),
      nextPageToken: response.data.nextPageToken ?? null,
    };
  }

  /** The file's metadata, after checking it is a live Travel Life backup. */
  private async getBackupFile(userId: number, fileId: string): Promise<DriveFile> {
    assertFileId(fileId);
    const response = await driveRequest<DriveFile>(
      userId,
      {
        method: 'GET',
        url: `${DRIVE_API}/files/${fileId}`,
        params: { fields: 'id,name,size,trashed,appProperties' },
      },
      BACKUP_NOT_FOUND
    );
    const file = response.data;
    if (file.trashed || file.appProperties?.app !== APP_TAG) {
      throw new AppError(BACKUP_NOT_FOUND, 404);
    }
    if (file.size !== undefined && Number(file.size) > MAX_BACKUP_BYTES) {
      throw new AppError('That backup is over 100 MB, which is more than Travel Life can read back.', 413);
    }
    return file;
  }

  private async openBackupStream(userId: number, fileId: string): Promise<{ stream: Readable; file: DriveFile }> {
    const file = await this.getBackupFile(userId, fileId);
    const response = await driveRequest<Readable>(
      userId,
      {
        method: 'GET',
        url: `${DRIVE_API}/files/${fileId}`,
        params: { alt: 'media' },
        responseType: 'stream',
        timeout: TRANSFER_TIMEOUT_MS,
      },
      BACKUP_NOT_FOUND
    );
    const source = response.data;
    const capped = capBytes(MAX_BACKUP_BYTES);
    source.on('error', (error) => capped.destroy(error));
    capped.on('close', () => source.destroy());
    source.pipe(capped);
    return { stream: capped, file };
  }

  /** The backup as a byte stream (at most 100 MB) with a header-safe file name. */
  async downloadBackup(userId: number, fileId: string): Promise<{ stream: Readable; fileName: string }> {
    const { stream, file } = await this.openBackupStream(userId, fileId);
    return { stream, fileName: safeDownloadName(file.name) };
  }

  async restoreBackupFromDrive(
    userId: number,
    fileId: string,
    options: Partial<RestoreOptions> = {}
  ): Promise<{ message: string; stats: Awaited<ReturnType<typeof restoreService.restoreFromBackup>>['stats'] }> {
    const parsedOptions = RestoreOptionsSchema.parse(options);
    if (inFlightBackups.has(userId)) {
      throw new AppError(BUSY_MESSAGE, 409);
    }
    inFlightBackups.add(userId);
    try {
      const { stream } = await this.openBackupStream(userId, fileId);
      const chunks: Buffer[] = [];
      try {
        // axios stops watching the clock once a streamed response starts; without this a stalled
        // download would hold the user's lock until the server restarts.
        await pipeline(
          stream,
          async (source) => {
            for await (const chunk of source) chunks.push(chunk as Buffer);
          },
          { signal: AbortSignal.timeout(TRANSFER_TIMEOUT_MS) }
        );
      } catch (error) {
        if (error instanceof AppError) throw error;
        logger.warn(`[GoogleDrive] Download interrupted: ${formatGoogleError(await describeGoogleError(error))}`);
        throw new AppError("Couldn't reach Google Drive. Try again in a moment.", 502);
      }

      let raw: unknown;
      try {
        raw = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        throw new AppError("That file isn't a Travel Life backup.", 400);
      }

      const backupData = verifyAndParseBackup(raw, userId);
      const result = await restoreService.restoreFromBackup(userId, backupData, parsedOptions);
      return { message: result.message, stats: result.stats };
    } finally {
      inFlightBackups.delete(userId);
    }
  }

  /** Moves the backup to Drive's Trash, where it stays recoverable for 30 days. */
  async trashBackup(userId: number, fileId: string): Promise<void> {
    await this.getBackupFile(userId, fileId);
    await driveRequest<unknown>(
      userId,
      {
        method: 'PATCH',
        url: `${DRIVE_API}/files/${fileId}`,
        params: { fields: 'id' },
        data: { trashed: true },
      },
      BACKUP_NOT_FOUND
    );
  }
}

export const googleDriveService = new GoogleDriveService();
export default googleDriveService;
