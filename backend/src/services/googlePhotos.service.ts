import axios from 'axios';
import crypto from 'crypto';
import fs from 'fs';
import fsPromises from 'fs/promises';
import path from 'path';
import { pipeline } from 'stream/promises';
import { Transform } from 'stream';
import prisma from '../config/database';
import { config } from '../config';
import logger from '../config/logger';
import { AppError } from '../errors/errors';
import { publicRequestOptions } from '../security/integrationRequestGuard';
import { verifyTripAccessWithPermission, verifyEntityInTrip } from './_shared/tripAccess';
import googleAuthService from './googleAuth.service';
import photoService from './photo.service';
import type {
  GooglePickedMediaItem,
  GooglePickedMediaItemsResponse,
  GooglePickerSession,
  ImportGooglePhotosInput,
} from '../types/googlePhotos.types';

const PICKER_API_BASE = 'https://photospicker.googleapis.com/v1';
const HTTP_TIMEOUT_MS = 20_000;
const DOWNLOAD_TIMEOUT_MS = 60_000;
const IMPORT_CONCURRENCY = 3;
const MAX_IMPORT_ITEMS = 200;

const ALLOWED_PREVIEW_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const UPLOADS_TEMP_DIR = path.join(path.resolve(config.upload.dir), 'temp');

/**
 * Strictly validate that a Google Photos media baseUrl uses HTTPS on Google's
 * dedicated photo CDN hosts (`lh*.googleusercontent.com`, plus
 * `video-downloads.googleusercontent.com` for downloads), with no port,
 * userinfo, query string, or fragment before appending Google size suffixes.
 * Prevents SSRF and OAuth Bearer-token exfiltration to tenant-controlled
 * `*.googleusercontent.com` subdomains.
 */
export function isAllowedGoogleMediaUrl(rawUrl: string, allowVideoHost = false): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.port !== '' || parsed.username !== '' || parsed.password !== '') return false;
    if (parsed.search !== '' || parsed.hash !== '') return false;
    const host = parsed.hostname.toLowerCase();
    if (/^lh\d+\.googleusercontent\.com$/.test(host)) return true;
    if (allowVideoHost && host === 'video-downloads.googleusercontent.com') return true;
    return false;
  } catch {
    return false;
  }
}

function handlePickerApiError(error: unknown, fallbackMessage: string): never {
  if (error instanceof AppError) {
    throw error;
  }
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 401 || status === 403) {
      throw new AppError(
        'Google Photos rejected the request. Reconnect Google Photos in Settings.',
        409
      );
    }
    if (status === 404) {
      throw new AppError('That Google Photos selection session expired. Start a new one.', 404);
    }
    if (status === 429) {
      throw new AppError('Google Photos rate limit reached. Wait a moment and try again.', 429);
    }
  }
  logger.warn(
    `[GooglePhotos] API request failed: ${error instanceof Error ? error.message : String(error)}`
  );
  throw new AppError(fallbackMessage, 502);
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

class GooglePhotosService {
  async createPickerSession(userId: number): Promise<GooglePickerSession> {
    const accessToken = await googleAuthService.getValidAccessToken(userId, 'photos');
    try {
      const response = await axios.post<GooglePickerSession>(
        `${PICKER_API_BASE}/sessions`,
        {},
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          timeout: HTTP_TIMEOUT_MS,
        }
      );
      return response.data;
    } catch (error) {
      handlePickerApiError(error, "Couldn't start a Google Photos selection session.");
    }
  }

  async getPickerSession(userId: number, sessionId: string): Promise<GooglePickerSession> {
    const accessToken = await googleAuthService.getValidAccessToken(userId, 'photos');
    try {
      const response = await axios.get<GooglePickerSession>(
        `${PICKER_API_BASE}/sessions/${encodeURIComponent(sessionId)}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          timeout: HTTP_TIMEOUT_MS,
        }
      );
      return response.data;
    } catch (error) {
      handlePickerApiError(error, "Couldn't check your Google Photos selection status.");
    }
  }

  async deletePickerSession(userId: number, sessionId: string): Promise<void> {
    try {
      const accessToken = await googleAuthService.getValidAccessToken(userId, 'photos');
      await axios.delete(`${PICKER_API_BASE}/sessions/${encodeURIComponent(sessionId)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        timeout: HTTP_TIMEOUT_MS,
      });
    } catch (error) {
      // Session cleanup is best-effort (sessions expire automatically on Google's side).
      logger.debug(
        `[GooglePhotos] Failed to delete picker session ${sessionId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  async listPickedMediaItems(
    userId: number,
    sessionId: string,
    pageToken?: string
  ): Promise<GooglePickedMediaItemsResponse> {
    const accessToken = await googleAuthService.getValidAccessToken(userId, 'photos');
    try {
      const response = await axios.get<GooglePickedMediaItemsResponse>(
        `${PICKER_API_BASE}/mediaItems`,
        {
          params: {
            sessionId,
            pageSize: 100,
            ...(pageToken ? { pageToken } : {}),
          },
          headers: { Authorization: `Bearer ${accessToken}` },
          timeout: HTTP_TIMEOUT_MS,
        }
      );
      return {
        mediaItems: Array.isArray(response.data?.mediaItems) ? response.data.mediaItems : [],
        nextPageToken: response.data?.nextPageToken,
      };
    } catch (error) {
      handlePickerApiError(error, "Couldn't load the photos you selected from Google Photos.");
    }
  }

  async listAllPickedMediaItems(
    userId: number,
    sessionId: string
  ): Promise<GooglePickedMediaItem[]> {
    const items: GooglePickedMediaItem[] = [];
    let pageToken: string | undefined;
    let pages = 0;
    const MAX_PAGES = 10; // Safety bound (up to 1,000 items per session)

    do {
      const page = await this.listPickedMediaItems(userId, sessionId, pageToken);
      items.push(...page.mediaItems);
      pageToken = page.nextPageToken;
      pages += 1;
    } while (pageToken && pages < MAX_PAGES);

    return items;
  }

  async getPreviewThumbnail(
    userId: number,
    baseUrl: string
  ): Promise<{ data: Buffer; contentType: string }> {
    if (!isAllowedGoogleMediaUrl(baseUrl, false)) {
      throw new AppError('Invalid Google Photos media URL.', 400);
    }

    const accessToken = await googleAuthService.getValidAccessToken(userId, 'photos');
    try {
      const response = await axios.get<ArrayBuffer>(`${baseUrl}=w400-h400-c`, {
        ...publicRequestOptions(),
        headers: { Authorization: `Bearer ${accessToken}` },
        responseType: 'arraybuffer',
        maxRedirects: 0,
        timeout: HTTP_TIMEOUT_MS,
        maxContentLength: 5 * 1024 * 1024,
      });

      const rawType =
        typeof response.headers['content-type'] === 'string'
          ? response.headers['content-type'].split(';')[0].trim().toLowerCase()
          : '';
      const contentType = ALLOWED_PREVIEW_MIMES.has(rawType) ? rawType : 'image/jpeg';

      return {
        data: Buffer.from(response.data),
        contentType,
      };
    } catch (error) {
      handlePickerApiError(error, "Couldn't load preview thumbnail from Google Photos.");
    }
  }

  async downloadMediaToTempFile(
    userId: number,
    baseUrl: string,
    isVideo: boolean
  ): Promise<string> {
    if (!isAllowedGoogleMediaUrl(baseUrl, isVideo)) {
      throw new AppError('Invalid Google Photos media URL.', 400);
    }

    const accessToken = await googleAuthService.getValidAccessToken(userId, 'photos');
    await fsPromises.mkdir(UPLOADS_TEMP_DIR, { recursive: true });
    const tempPath = path.join(UPLOADS_TEMP_DIR, `gphotos-${crypto.randomUUID()}.tmp`);

    let currentUrl = `${baseUrl}=${isVideo ? 'dv' : 'd'}`;
    const maxBytes = config.upload.maxFileSize;

    try {
      let response = await axios.get(currentUrl, {
        ...publicRequestOptions(),
        headers: { Authorization: `Bearer ${accessToken}` },
        responseType: 'stream',
        maxRedirects: 0,
        validateStatus: (status) => status >= 200 && status < 400,
        timeout: DOWNLOAD_TIMEOUT_MS,
      });

      // Google video downloads (`=dv`) may redirect once to video-downloads.googleusercontent.com;
      // validate the redirect host strictly before following.
      if (response.status >= 300 && response.status < 400 && typeof response.headers.location === 'string') {
        const nextUrl = new URL(response.headers.location, currentUrl);
        if (
          nextUrl.protocol !== 'https:' ||
          nextUrl.port !== '' ||
          !(
            /^lh\d+\.googleusercontent\.com$/.test(nextUrl.hostname.toLowerCase()) ||
            nextUrl.hostname.toLowerCase() === 'video-downloads.googleusercontent.com'
          )
        ) {
          throw new AppError('Google Photos redirected to an unexpected host.', 502);
        }
        currentUrl = nextUrl.toString();
        response = await axios.get(currentUrl, {
          ...publicRequestOptions(),
          headers: { Authorization: `Bearer ${accessToken}` },
          responseType: 'stream',
          maxRedirects: 0,
          timeout: DOWNLOAD_TIMEOUT_MS,
        });
      }

      if (response.status < 200 || response.status >= 300) {
        throw new AppError("Couldn't download media from Google Photos.", 502);
      }

      let bytesReceived = 0;
      const sizeGuard = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          bytesReceived += chunk.length;
          if (bytesReceived > maxBytes) {
            callback(new AppError('That file is larger than the upload size limit.', 413));
            return;
          }
          callback(null, chunk);
        },
      });

      await pipeline(response.data, sizeGuard, fs.createWriteStream(tempPath));
      return tempPath;
    } catch (error) {
      try {
        await fsPromises.unlink(tempPath);
      } catch {
        /* ignore cleanup errors */
      }
      if (error instanceof AppError) throw error;
      throw new AppError("Couldn't download media from Google Photos.", 502);
    }
  }

  async importPickedPhotosToTrip(userId: number, input: ImportGooglePhotosInput) {
    await verifyTripAccessWithPermission(userId, input.tripId, 'edit');

    if (input.locationId) {
      await verifyEntityInTrip('location', input.locationId, input.tripId);
    }

    // Fetch authoritative picked items from Google server-side (never trust client-supplied baseUrls)
    const allPicked = await this.listAllPickedMediaItems(userId, input.sessionId);
    const filterSet = input.mediaItemIds ? new Set(input.mediaItemIds) : null;
    const selected = filterSet ? allPicked.filter((item) => filterSet.has(item.id)) : allPicked;

    if (selected.length > MAX_IMPORT_ITEMS) {
      throw new AppError(
        `You can import up to ${MAX_IMPORT_ITEMS} photos at a time. Select fewer photos and try again.`,
        400
      );
    }

    if (selected.length === 0) {
      return {
        imported: [],
        skippedDuplicates: 0,
        failed: [],
      };
    }

    const existingPhotos = await prisma.photo.findMany({
      where: {
        tripId: input.tripId,
        googlePhotosId: { in: selected.map((item) => item.id) },
      },
      select: { googlePhotosId: true },
    });
    const existingSet = new Set(
      existingPhotos.map((p) => p.googlePhotosId).filter((id): id is string => Boolean(id))
    );

    const toImport: GooglePickedMediaItem[] = [];
    let skippedDuplicates = 0;
    for (const item of selected) {
      if (existingSet.has(item.id)) {
        skippedDuplicates += 1;
      } else {
        toImport.push(item);
      }
    }

    const imported: unknown[] = [];
    let duplicatesFoundOnImport = 0;
    const failed: Array<{ id: string; filename: string; reason: string }> = [];

    // Process in bounded batches to avoid overwhelming memory/CPU
    for (let i = 0; i < toImport.length; i += IMPORT_CONCURRENCY) {
      const batch = toImport.slice(i, i + IMPORT_CONCURRENCY);
      await Promise.all(
        batch.map(async (item) => {
          const filename = item.mediaFile?.filename || item.id;
          const baseUrl = item.mediaFile?.baseUrl;
          const isVideo = item.type === 'VIDEO';
          if (!baseUrl || !isAllowedGoogleMediaUrl(baseUrl, isVideo)) {
            failed.push({ id: item.id, filename, reason: 'Missing or invalid media URL' });
            return;
          }

          try {
            const tempPath = await this.downloadMediaToTempFile(userId, baseUrl, isVideo);
            const photo = await photoService.importGooglePhotoFromFile(userId, tempPath, {
              tripId: input.tripId,
              googlePhotosId: item.id,
              caption: input.caption ?? null,
              locationId: input.locationId ?? null,
              takenAt: item.createTime ?? null,
            });
            imported.push(photo);
          } catch (error) {
            // A concurrent request imported the same item between the check above and the
            // insert; importGooglePhotoFromFile has already removed this attempt's files.
            if (isUniqueConstraintError(error)) {
              duplicatesFoundOnImport += 1;
              return;
            }
            // Only our own friendly messages go to the client; anything else may carry
            // paths, SQL or upstream detail.
            const reason =
              error instanceof AppError ? error.message : "Couldn't import this photo. Try again.";
            logger.warn(
              `[GooglePhotos] Failed to import item ${item.id}: ${
                error instanceof Error ? error.message : String(error)
              }`
            );
            failed.push({ id: item.id, filename, reason });
          }
        })
      );
    }

    // The Picker session is left open: the client imports in several requests and ends
    // the session itself once every batch is done, so failed items can be retried.
    return {
      imported,
      skippedDuplicates: skippedDuplicates + duplicatesFoundOnImport,
      failed,
    };
  }
}

export const googlePhotosService = new GooglePhotosService();
export default googlePhotosService;
