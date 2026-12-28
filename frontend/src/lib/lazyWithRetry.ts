/**
 * React.lazy that copes with a chunk that fails to load, usually a stale hash after a deploy.
 *
 * By default it reloads the page once, then retries. The guard is kept in sessionStorage per
 * chunk name, so one chunk that keeps failing cannot reload forever just because others load.
 * Pass `{ reload: false }` where a reload would lose unsaved work.
 */

import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const RELOAD_KEY_PREFIX = 'travel_life_chunk_reload';

export interface LazyWithRetryOptions {
  /** False: retry the import, but never reload the page. */
  reload?: boolean;
}

export function isChunkLoadError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String(err.name) : '';
  const message = 'message' in err ? String(err.message) : '';
  return (
    name === 'ChunkLoadError' ||
    message.includes('Loading chunk') ||
    message.includes('Failed to fetch dynamically imported module') ||
    message.includes('Importing a module script failed') ||
    message.includes('error loading dynamically imported module') ||
    message.includes('Load failed')
  );
}

/** Reloads the page unless this chunk already caused a reload, or that cannot be recorded. */
function reloadOnce(key: string): void {
  try {
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      window.location.reload();
    }
  } catch {
    // Without sessionStorage there is no way to stop a reload loop, so never reload.
  }
}

/** The loader behind `lazyWithRetry`. `chunkName` must be unique to the chunk. */
export function loadWithRetry<T>(
  chunkName: string,
  importFn: () => Promise<T>,
  { reload = true }: LazyWithRetryOptions = {}
): Promise<T> {
  const key = `${RELOAD_KEY_PREFIX}:${chunkName}`;
  return importFn().then(
    (mod) => {
      try {
        sessionStorage.removeItem(key);
      } catch {
        // Storage can be blocked in restricted browsing contexts.
      }
      return mod;
    },
    (err: unknown) => {
      if (reload && isChunkLoadError(err)) reloadOnce(key);
      return importFn();
    }
  );
}

export function lazyWithRetry<P extends object>(
  chunkName: string,
  importFn: () => Promise<{ default: ComponentType<P> }>,
  options?: LazyWithRetryOptions
): LazyExoticComponent<ComponentType<P>> {
  return lazy(() => loadWithRetry(chunkName, importFn, options));
}
