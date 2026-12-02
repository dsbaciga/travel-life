/**
 * The city a place sits in, for browsing a trip "by city".
 *
 * The parser lives in `packages/shared` (so the phone can derive a city offline with the same rules)
 * and is vendored here: edit `packages/shared/src/constants/cityFromAddress.ts`, then run
 * `npm run sync:vendored` from the repo root. This file keeps the import path the services use.
 */
export * from './vendored/cityFromAddress';
