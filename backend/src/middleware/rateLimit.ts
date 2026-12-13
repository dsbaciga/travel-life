import rateLimit from 'express-rate-limit';
import type { Request } from 'express';

/**
 * Build a per-user key generator that falls back to client IP when the request
 * is unauthenticated. Must be applied AFTER `authenticate` for the per-user
 * keying to take effect; otherwise it degrades to per-IP.
 */
const userOrIpKey = (req: Request): string => {
  const userId = req.user?.userId;
  if (typeof userId === 'number') return `user:${userId}`;
  // express-rate-limit's default key when no generator is supplied is req.ip,
  // which it ensures is populated when `trust proxy` is set (it is in index.ts).
  return `ip:${req.ip ?? 'unknown'}`;
};

/**
 * Proxied image/tile bytes (Immich assets, Google Map tiles, Google Photos Picker previews).
 * A photo grid or panning map asks for dozens of these in parallel, so they use the
 * dedicated `mediaRateLimiter` instead of the general 100/min API limiter.
 */
const MEDIA_PATH =
  /^\/api\/(?:immich\/assets\/[^/]+\/(?:thumbnail|original)|google-maps\/tiles\/[^/]+\/[^/]+\/\d+\/\d+\/\d+|google-photos\/picker\/preview)(\?|$)/;

export const isMediaRequest = (req: Pick<Request, 'method' | 'originalUrl'>): boolean =>
  (req.method === 'GET' || req.method === 'HEAD') && MEDIA_PATH.test(req.originalUrl);

/**
 * Limiter for proxied image bytes. They are kept out of the general API limiter (see index.ts),
 * otherwise opening a photo-heavy trip uses up the budget and every other request answers 429.
 * Per IP, because it runs before `authenticate`.
 */
export const mediaRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10000,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !isMediaRequest(req),
  message: 'Too many requests. Wait a few minutes and try again.',
});

/**
 * General rate limiter for normal API usage
 * Allows 100 requests per minute per IP
 */
export const generalRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 100, // 100 requests per minute
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
  message: {
    status: 'error',
    message: 'Too many requests. Wait a few minutes and try again.',
  },
});

/**
 * Strict rate limiter for sensitive endpoints like user search
 * Prevents user enumeration attacks by limiting search requests
 * Allows 10 requests per minute per IP
 */
export const sensitiveEndpointRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: 10, // 10 requests per minute
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
  message: {
    status: 'error',
    message: 'Too many searches. Wait a moment and try again.',
  },
  // Skip successful requests - only count failed or rate-limited ones
  // This is optional; remove if you want to count all requests
  skipSuccessfulRequests: false,
});

/**
 * Very strict rate limiter for authentication endpoints
 * Prevents brute force attacks on login/register
 * Allows 5 requests per minute per IP
 */
export const authRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: 5, // 5 requests per minute
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 'error',
    message: 'Too many sign-in attempts. Wait a moment and try again.',
  },
});

/**
 * Rate limiter for endpoints that call an external LLM provider.
 * Each call costs real money or burns shared provider quota, so this is
 * keyed per-user (with IP fallback for unauthenticated edge cases).
 *
 * IMPORTANT: This middleware MUST be applied AFTER `authenticate` so that
 * `req.user.userId` is populated; otherwise it silently degrades to per-IP keying.
 *
 * Defaults: 20 requests per hour. Override via env vars:
 *   - AI_RATE_LIMIT_MAX        (integer, default 20)
 *   - AI_RATE_LIMIT_WINDOW_MS  (integer ms, default 3_600_000)
 */
const aiMax = Number(process.env.AI_RATE_LIMIT_MAX) || 20;
const aiWindowMs = Number(process.env.AI_RATE_LIMIT_WINDOW_MS) || 60 * 60 * 1000;

export const aiLimiter = rateLimit({
  windowMs: aiWindowMs,
  max: aiMax,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userOrIpKey,
  message: {
    status: 'error',
    message: `Too many AI requests. Wait a while and try again. The limit is ${aiMax} per hour.`,
  },
});

/**
 * Rate limiter for backup/restore endpoints. These operations are extremely
 * expensive: `/backup/create` loads the entire user dataset, and
 * `/backup/restore` accepts up to 100 MB and runs a long transaction.
 *
 * Per-user (with IP fallback). MUST be applied AFTER `authenticate`.
 *
 * Defaults: 5 requests per hour. Override via env vars:
 *   - BACKUP_RATE_LIMIT_MAX        (integer, default 5)
 *   - BACKUP_RATE_LIMIT_WINDOW_MS  (integer ms, default 3_600_000)
 */
const backupMax = Number(process.env.BACKUP_RATE_LIMIT_MAX) || 5;
const backupWindowMs = Number(process.env.BACKUP_RATE_LIMIT_WINDOW_MS) || 60 * 60 * 1000;

export const backupLimiter = rateLimit({
  windowMs: backupWindowMs,
  max: backupMax,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userOrIpKey,
  message: {
    status: 'error',
    message: `Too many backup or restore requests. Wait a while and try again. The limit is ${backupMax} per hour.`,
  },
});

/**
 * Rate limiter for endpoints that force a refresh against a metered third-party
 * provider (OpenWeatherMap, AviationStack). Each of these fans out to one
 * outbound call per trip day / per flight, so a handful of requests can burn a
 * monthly quota — the same reasoning behind `aiLimiter` and `backupLimiter`.
 *
 * Per-user (with IP fallback). MUST be applied AFTER `authenticate`, otherwise
 * it silently degrades to per-IP keying.
 *
 * Defaults: 30 requests per hour. Override via env vars:
 *   - EXTERNAL_API_RATE_LIMIT_MAX        (integer, default 30)
 *   - EXTERNAL_API_RATE_LIMIT_WINDOW_MS  (integer ms, default 3_600_000)
 */
const externalApiMax = Number(process.env.EXTERNAL_API_RATE_LIMIT_MAX) || 30;
const externalApiWindowMs =
  Number(process.env.EXTERNAL_API_RATE_LIMIT_WINDOW_MS) || 60 * 60 * 1000;

export const externalApiLimiter = rateLimit({
  windowMs: externalApiWindowMs,
  max: externalApiMax,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userOrIpKey,
  message: {
    status: 'error',
    message: `Too many refresh requests. Wait a while and try again. The limit is ${externalApiMax} per hour.`,
  },
});

/**
 * Import batches: the Google Maps places import (25 places per request) and the Google Photos
 * import (10 items per request). A big file or selection is dozens of requests in a row, so
 * these get their own, larger allowance and do not use up the weather and flight refreshes that
 * share `externalApiLimiter`.
 *
 * Per-user (with IP fallback). MUST be applied AFTER `authenticate`.
 *
 * Defaults: 300 requests per hour. Override via env vars:
 *   - IMPORT_BATCH_RATE_LIMIT_MAX        (integer, default 300)
 *   - IMPORT_BATCH_RATE_LIMIT_WINDOW_MS  (integer ms, default 3_600_000)
 */
const importBatchMax = Number(process.env.IMPORT_BATCH_RATE_LIMIT_MAX) || 300;
const importBatchWindowMs =
  Number(process.env.IMPORT_BATCH_RATE_LIMIT_WINDOW_MS) || 60 * 60 * 1000;

export const importBatchLimiter = rateLimit({
  windowMs: importBatchWindowMs,
  max: importBatchMax,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userOrIpKey,
  message: {
    status: 'error',
    message: `You've imported a lot in the last hour (the limit is ${importBatchMax} batches). Wait a while, then import the rest.`,
  },
});

/**
 * Nearby food search. Each search that misses the cache is a request to the public
 * Overpass service, so this is per user: 30 searches a minute is plenty for someone
 * flipping diet chips (those are served from the cache) and walking between searches.
 *
 * Must be applied AFTER `authenticate`. Override with NEARBY_FOOD_RATE_LIMIT_MAX.
 */
const nearbyFoodMax = Number(process.env.NEARBY_FOOD_RATE_LIMIT_MAX) || 30;

export const nearbyFoodLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: nearbyFoodMax,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userOrIpKey,
  message: {
    status: 'error',
    message: 'Too many nearby searches. Wait a minute and try again.',
  },
});

/**
 * Rate limiter for the day travel-time route. The trip view asks once per visible day, so a long
 * trip opened a couple of times in a minute is hundreds of cheap, mostly cached requests; the
 * limit only stops a runaway client from draining the routing quota. Per user (IP fallback); MUST be
 * applied AFTER `authenticate`. Override with TRAVEL_TIMES_RATE_LIMIT_MAX (default 240 a minute).
 */
const travelTimesMax = Number(process.env.TRAVEL_TIMES_RATE_LIMIT_MAX) || 240;

export const travelTimesLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: travelTimesMax,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userOrIpKey,
  message: {
    status: 'error',
    message: 'Too many travel time requests. Wait a minute and try again.',
  },
});

/**
 * Rate limiter for routes that send a trip invitation email (invite and resend). Without it any
 * account could use the server's mail as a relay. Per-user (IP fallback); MUST be applied AFTER
 * `authenticate`.
 *
 * Defaults: 20 per hour. Override via env vars:
 *   - TRIP_INVITATION_RATE_LIMIT_MAX        (integer, default 20)
 *   - TRIP_INVITATION_RATE_LIMIT_WINDOW_MS  (integer ms, default 3_600_000)
 */
const tripInvitationMax = Number(process.env.TRIP_INVITATION_RATE_LIMIT_MAX) || 20;
const tripInvitationWindowMs = Number(process.env.TRIP_INVITATION_RATE_LIMIT_WINDOW_MS) || 60 * 60 * 1000;

export const tripInvitationLimiter = rateLimit({
  windowMs: tripInvitationWindowMs,
  max: tripInvitationMax,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userOrIpKey,
  message: {
    status: 'error',
    message: `Too many invitations. Wait a while and try again. The limit is ${tripInvitationMax} per hour.`,
  },
});
