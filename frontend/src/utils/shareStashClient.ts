import {
  SHARE_CACHE,
  isStashExpired,
  isValidShareId,
  stashRequestUrl,
  type StashMeta,
} from './shareStash';
import type { AddAnythingPrefill } from '../store/addAnythingStore';

/**
 * Reads a payload the service worker parked from the share sheet, then deletes it.
 * Returns null when there is none (no service worker, already read, expired).
 * The caller opens the Add anything sheet with the result; nothing is sent.
 */
export async function takeSharedPayload(id: string | null): Promise<AddAnythingPrefill | null> {
  if (!isValidShareId(id) || typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(SHARE_CACHE);
    const metaResponse = await cache.match(stashRequestUrl(id, 'meta'));
    if (!metaResponse) return null;
    const meta = (await metaResponse.json()) as StashMeta;
    if (isStashExpired(meta)) {
      await deleteStash(cache, id, meta.files?.length ?? 0);
      return null;
    }
    const files: File[] = [];
    for (let i = 0; i < (meta.files?.length ?? 0); i++) {
      const response = await cache.match(stashRequestUrl(id, i));
      if (!response) continue;
      const info = meta.files[i];
      files.push(new File([await response.blob()], info.name, { type: info.type }));
    }
    await deleteStash(cache, id, meta.files?.length ?? 0);
    return {
      title: meta.title,
      text: meta.text,
      url: meta.url,
      file: files[0] ?? null,
      extraFiles: Math.max(0, files.length - 1),
    };
  } catch {
    return null;
  }
}

async function deleteStash(cache: Cache, id: string, fileCount: number): Promise<void> {
  await cache.delete(stashRequestUrl(id, 'meta'));
  for (let i = 0; i < fileCount; i++) await cache.delete(stashRequestUrl(id, i));
}

/** Removes stashes nobody collected. Safe to call at any time. */
export async function purgeExpiredShares(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(SHARE_CACHE);
    for (const request of await cache.keys()) {
      if (!request.url.endsWith('/meta')) continue;
      const meta = (await (await cache.match(request))?.json()) as StashMeta | undefined;
      if (!meta || isStashExpired(meta)) {
        const id = new URL(request.url).pathname.split('/').slice(-2)[0];
        await deleteStash(cache, id, meta?.files?.length ?? SHARE_FILE_FALLBACK);
      }
    }
  } catch {
    // Housekeeping only.
  }
}

const SHARE_FILE_FALLBACK = 5;
