/// <reference lib="webworker" />
/**
 * Custom service worker (injectManifest strategy).
 *
 * Re-creates the exact behavior of the previous generateSW configuration
 * (precaching, SPA navigation fallback, runtime caching with the SAME cache
 * names/limits so existing user caches keep working) and adds Web Push
 * notification handling, which generateSW cannot provide.
 */
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import type { PrecacheEntry } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { clientsClaim } from 'workbox-core';
import {
  SHARE_CACHE,
  SHARE_MAX_STASHES,
  SHARE_MAX_TOTAL_BYTES,
  SHARE_PATH,
  isStashExpired,
  sanitizeShare,
  stashRequestUrl,
  type ShareErrorCode,
  type StashMeta,
} from './utils/shareStash';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
};

// --- Precaching (equivalent to generateSW globPatterns output) ---
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// registerType: 'autoUpdate' semantics - activate new SW versions immediately
self.skipWaiting();
clientsClaim();

// --- PWA share target ---
// The manifest's share_target POSTs the phone's share sheet payload to SHARE_PATH.
// Any website can send that same POST, so this only parks the payload in Cache
// Storage (capped, typed, short-lived) and redirects into the app, which asks
// the user to confirm in the Add anything sheet. Nothing is uploaded here.
// Registered before the navigation fallback; the NavigationRoute only handles GET.

async function dropShareStash(cache: Cache, id: string): Promise<void> {
  const metaResponse = await cache.match(stashRequestUrl(id, 'meta'));
  const meta = metaResponse ? ((await metaResponse.json()) as StashMeta) : null;
  await cache.delete(stashRequestUrl(id, 'meta'));
  for (let i = 0; i < (meta?.files.length ?? 5); i++) await cache.delete(stashRequestUrl(id, i));
}

/** Deletes expired stashes and, past the cap, the oldest ones. */
async function pruneShareStashes(cache: Cache): Promise<void> {
  const entries: Array<{ id: string; createdAt: number }> = [];
  for (const request of await cache.keys()) {
    if (!request.url.endsWith('/meta')) continue;
    const id = new URL(request.url).pathname.split('/').slice(-2)[0];
    try {
      const meta = (await (await cache.match(request))!.json()) as StashMeta;
      if (isStashExpired(meta)) await dropShareStash(cache, id);
      else entries.push({ id, createdAt: meta.createdAt });
    } catch {
      await dropShareStash(cache, id);
    }
  }
  entries.sort((a, b) => a.createdAt - b.createdAt);
  while (entries.length >= SHARE_MAX_STASHES) {
    await dropShareStash(cache, entries.shift()!.id);
  }
}

function shareRedirect(query: string): Response {
  return Response.redirect(new URL(`${SHARE_PATH}?${query}`, self.location.origin).toString(), 303);
}

async function handleShareTarget(request: Request): Promise<Response> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > SHARE_MAX_TOTAL_BYTES + 1024 * 1024) return shareRedirect('error=too-large');
  try {
    const form = await request.formData();
    const files = form
      .getAll('files')
      .filter((value): value is File => typeof value !== 'string');
    const clean = sanitizeShare({
      title: form.get('title'),
      text: form.get('text'),
      url: form.get('url'),
      files: files.map((file) => ({ name: file.name, type: file.type, size: file.size })),
    });
    if (clean.error) return shareRedirect(`error=${clean.error satisfies ShareErrorCode}`);

    const cache = await caches.open(SHARE_CACHE);
    await pruneShareStashes(cache);
    const id = crypto.randomUUID();
    const kept = clean.keep.map((index) => files[index]);
    const meta: StashMeta = {
      createdAt: Date.now(),
      title: clean.title,
      text: clean.text,
      url: clean.url,
      files: kept.map((file) => ({ name: file.name.slice(0, 200), type: file.type, size: file.size })),
    };
    for (let i = 0; i < kept.length; i++) {
      await cache.put(
        stashRequestUrl(id, i),
        new Response(kept[i], { headers: { 'Content-Type': kept[i].type || 'application/octet-stream' } })
      );
    }
    await cache.put(stashRequestUrl(id, 'meta'), new Response(JSON.stringify(meta), { headers: { 'Content-Type': 'application/json' } }));
    return shareRedirect(`id=${id}`);
  } catch {
    return shareRedirect('error=lost');
  }
}

registerRoute(
  ({ url, request }) => request.method === 'POST' && url.pathname === SHARE_PATH,
  ({ request }) => handleShareTarget(request),
  'POST'
);

// --- SPA navigation fallback ---
// Serve index.html for all navigation requests so React Router handles
// client-side routing correctly (same denylist as before).
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [/^\/api\//, /^\/uploads\//, /^\/offline\.html$/],
  })
);

// --- Runtime caching (translated 1:1 from the previous workbox.runtimeCaching) ---

// Static hashed font subsets excluded from install-time precache (e.g. non-Latin
// unicode-range subsets). Filenames are content-hashed so CacheFirst is safe.
registerRoute(
  ({ url, request }) =>
    url.origin === self.location.origin &&
    url.pathname.startsWith('/assets/') &&
    (request.destination === 'font' || url.pathname.endsWith('.woff2')),
  new CacheFirst({
    cacheName: 'static-fonts',
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({
        maxEntries: 60,
        maxAgeSeconds: 60 * 60 * 24 * 365, // 1 year (content-hashed)
      }),
    ],
  })
);

// Lazy-loaded hashed JS/CSS chunks excluded from install-time precache.
// Workbox precacheAndRoute runs first, so this only handles non-precached chunks
// and caches them on first visit for offline reuse.
registerRoute(
  ({ url }) =>
    url.origin === self.location.origin &&
    url.pathname.startsWith('/assets/') &&
    /\.(js|css)$/.test(url.pathname),
  new CacheFirst({
    cacheName: 'lazy-assets',
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({
        maxEntries: 100,
        maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
      }),
    ],
  })
);

// API responses - Network first, fallback to cache
registerRoute(
  /^.*\/api\/(trips|locations|activities|transportation|lodging|journal|photos|albums)/,
  new NetworkFirst({
    cacheName: 'api-cache',
    networkTimeoutSeconds: 10,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 200,
        maxAgeSeconds: 60 * 60 * 24 * 7, // 7 days
      }),
    ],
  })
);

// Photo thumbnails - Cache first for fast loading
registerRoute(
  /^.*\/uploads\/.*\.(jpg|jpeg|png|gif|webp)(\?.*)?$/i,
  new CacheFirst({
    cacheName: 'photo-thumbnails',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 500,
        maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
      }),
    ],
  })
);

// Map tiles - Cache first with long expiration
registerRoute(
  /^https:\/\/.*tile.*\.(openstreetmap|osm|maptiler|mapbox|stamen).*\.(png|jpg|jpeg|webp)$/i,
  new CacheFirst({
    cacheName: 'map-tiles',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 1000,
        maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
      }),
    ],
  })
);

// Alternative pattern for map tiles (covers more tile servers)
registerRoute(
  /^https:\/\/[a-c]\.tile\.openstreetmap\.org\//,
  new CacheFirst({
    cacheName: 'map-tiles',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 1000,
        maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
      }),
    ],
  })
);

// Nominatim geocoding - Cache first since location data rarely changes
registerRoute(
  /^.*nominatim.*\/(search|reverse)/i,
  new CacheFirst({
    cacheName: 'geocoding-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 200,
        maxAgeSeconds: 60 * 60 * 24 * 90, // 90 days
      }),
    ],
  })
);

// --- Web Push notifications ---

interface PushNotificationData {
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
}

self.addEventListener('push', (event: PushEvent) => {
  let payload: PushNotificationData = {};
  if (event.data) {
    try {
      payload = event.data.json() as PushNotificationData;
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title = payload.title || 'Travel Life';
  const options: NotificationOptions = {
    body: payload.body || '',
    data: { url: payload.url || '/' },
    tag: payload.tag,
    icon: '/icons/icon-192.png?v=2',
    badge: '/icons/icon-96.png?v=2',
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close();
  const data = event.notification.data as { url?: string } | undefined;
  const url = data?.url || '/';

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      // Focus an existing window and navigate it to the target URL
      for (const client of clientList) {
        await client.focus();
        if (new URL(client.url).pathname !== url) {
          try {
            await client.navigate(url);
          } catch {
            // Some browsers disallow navigate() from the SW; the app is focused anyway
          }
        }
        return;
      }

      await self.clients.openWindow(url);
    })()
  );
});
