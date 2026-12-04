# Mobile App and Shared Package

The repository holds three code bases besides the web app's `backend/` and `frontend/`:

| Directory | What it is | Own docs |
| --------- | ---------- | -------- |
| `packages/shared/` | `@travel-life/shared`: pure, platform-agnostic domain code | this file |
| `mobile/` | Expo / React Native Android companion app (offline mirror of trips) | [mobile/README.md](../../mobile/README.md), [mobile/AGENTS.md](../../mobile/AGENTS.md) |
| `tools/release-verify/` | Release verification tooling | [README](../../tools/release-verify/README.md) |

Each has its own `package.json` and `node_modules`; the root `package.json` only holds
convenience scripts (`npm run test:shared`, `test:mobile`, `sync:vendored`, …).

## `packages/shared`

Code that must behave identically in the API, the web app and the phone: geo math, maps deep
links, opening-hours evaluation, timezone helpers, itinerary time shifting, the receipt
parser, nearby-food scoring, entity-link rules, country facts, the city-from-address parser, the trip
"by city" grouping and the entity types/Zod schemas.
**No DOM, no React Native, no Node-only imports.** Entry point: `src/index.ts`.

### How each consumer imports it

| Consumer | Mechanism |
| -------- | --------- |
| `mobile/` | Metro resolver in `metro.config.js` plus a TypeScript path alias. No build or publish step |
| `frontend/` | **Does not import it.** The web app keeps its own copies of the equivalent helpers (see the note below) |
| `backend/` | **Vendored copies.** The backend Docker build context is `./backend`, so it cannot import from `packages/shared` |

### Vendoring into the backend

`packages/shared/scripts/sync-vendored.mjs` copies the few dependency-free modules the API
needs (currently `geo.ts`, `receiptParser.ts`, `nearbyFood.ts`, `countryFacts.ts`, `cityFromAddress.ts`,
`tripTint.ts`) into
`backend/src/services/_shared/vendored/`. Rules:

- **Never edit `backend/src/services/_shared/vendored/*` by hand** — each file is marked
  `GENERATED FILE - DO NOT EDIT`. Edit the source in `packages/shared/src/` and run
  `npm run sync:vendored` from the repo root.
- Only modules with **no imports** may be vendored (list lives in `VENDORED` in the script), except an
  import of a sibling that is vendored into the same directory under the same name: `cityFromAddress.ts`
  imports `./countryFacts`, which resolves identically in `packages/shared/src/constants/` and in
  `backend/src/services/_shared/vendored/`. `backend/src/services/_shared/cityFromAddress.ts` just
  re-exports the vendored copy.
- `node packages/shared/scripts/sync-vendored.mjs --check` exits 1 on drift, and a backend test
  (`VEND-001` in `services/__tests__/mobileCompanion.service.test.ts`) fails if a copy differs from its source.
- To vendor another module: make it import-free, add it to `VENDORED`, run the sync, commit both.

### Before adding code to shared

Put it here when two or more of backend/frontend/mobile need the same logic. Keep it
here-only-if-pure: anything touching `axios`, Prisma, `window`, or `react-native` belongs in the
consuming project. Add tests in `packages/shared/src/**/__tests__/` (Vitest, `npm run test:shared`).

`cities/tripCities.ts` is the by-city grouping (`groupTripByCity`) with the same rules as the server's
`GET /api/trips/:tripId/cities` (`backend/src/services/tripCities.service.ts`): same country and city
(case-insensitive) share a group, groups run in order of their earliest dated item with no-city "Other"
last, and a place nothing points at is "saved". Keep the two in step; the phone uses this one so the view
works offline and shows unsynced work.

Note the web frontend has its own copies of some helpers (`frontend/src/utils/timezone.ts`,
`utils/openingHours.ts`, `lib/mapsDeepLinks.ts`, `constants/countryFacts.ts`); when changing
behavior, check whether the shared version must change too.

## Mobile companion app (`mobile/`)

Expo (SDK 58) + React Native + Expo Router; Android is the supported target. Requires a
**development build**, not Expo Go. **Read [mobile/AGENTS.md](../../mobile/AGENTS.md) before touching Expo
APIs** — Expo APIs change every SDK, so look them up against the installed major version.

Layout, offline model (outbox, `local_<uuid>` ids, per-field conflict detection, serialized
SQLite driver), build instructions (including Windows long-path workarounds), the emulator
dev-seed script and the test approach are documented in [mobile/README.md](../../mobile/README.md).
Design intent and implementation status: [COMPANION_APP_PLAN.md](../plans/COMPANION_APP_PLAN.md).

Key rules:

- `mobile/app.json` is git-ignored (it holds API keys); `app.json.example` is the committed
  template. Config changes go in **both**.
- The offline core (`src/db`, `src/sync`, `src/domain`) has no React Native imports and is tested
  in Node against a fake API. Keep it that way; screens and native modules are only typechecked
  and linted.
- Run `npm test`, `npm run typecheck`, `npx tsc --noEmit -p tsconfig.test.json` and
  `npx eslint src` from `mobile/` before declaring work done.
- Plain `http` servers are refused unless on a local network (private IPs, `.local`, `localhost`).
- Screens are built from the shared kit, so reuse it before writing a one-off:
  - `components/ui.tsx`: `Screen`, `Card`, `Button`, `Chip`, `IconButton`, `Field` and friends. They are themed from `lib/theme.ts` and give Android ripples. `Screen`'s `footer` pins a form's Save button to the bottom edge. `PendingDot` marks an item with unsynced edits.
  - Mobile dark mode uses the web app's `dusk` grey ramp (`DUSK` in `lib/theme.ts`, mirroring `DUSK` in `frontend/tailwind.config.js`; see the [Style Guide](STYLE_GUIDE.md#dark-mode-colors)). `darkPalette` is built from it, `Card tone="hero"` is dusk-950 with a gold top bar, and the dark map style and widget colours follow it. Keep the two ramps in step and never hard-code slate hexes outside `lightPalette`.
  - Fonts match the web: Crimson Pro for `title`/`heading`, Manrope for everything else. Files load in `app/_layout.tsx`; `lib/fonts.ts` maps a variant to its weight-specific family (Android needs `CrimsonPro_700Bold`, not `fontWeight`) and falls back to the system font until loaded.
  - `lib/theme.ts` also holds `FAB_CLEARANCE` (bottom padding for lists under the tab bar, so rows clear the capture button) and `useRefreshColors()` (spread into every `RefreshControl`).
  - `lib/summaries.ts`: the pure wording behind the Today header (`summarizeSync` picks the one sync state worth showing, `describeBudget` feeds `components/BudgetMeter.tsx`).
  - `components/Icon.tsx`: icons by meaning (`<Icon name="parking" />`, or the `icon` prop on `Button`, `Chip` and `SheetAction`). Material Symbols on Android, SF Symbols on iOS, through `expo-symbols`. Don't use emoji as icons. To add one, add a name to `GLYPHS` in `components/iconGlyphs.ts` with the Android code point from `node_modules/expo-symbols/build/android/symbols.json`; a test checks every code point against that file.
  - `components/Skeleton.tsx`: `SkeletonList`, `SkeletonForm` and `SkeletonBlock` for a screen's first read, instead of rendering nothing.
  - Form sections: set `section` on the first field of a group in `lib/entityForms.ts` and `EntityForm` draws the heading.
  - `lib/toast.ts`: `showToast(message, { label: 'Undo', onPress })` confirms an action. `components/Toast.tsx` renders it.
  - `lib/feedback.ts`: haptics (`tapFeedback`, `successFeedback`, `warningFeedback`) and `copyWithFeedback`.
  - `components/ActionSheet.tsx`: `showActionSheet` for menus. Don't use `Alert.alert` for menus, because Android drops buttons past the third.

### Places and cities on the phone

Every item has one place: `locationId` on activities, stays, custom items, meals, journal entries and
photos, `startLocationId` / `endLocationId` on transport. Cities are a property of the place (`city`,
`countryCode`).

- **Mirror.** Entities are stored as JSON documents, so `city`, a photo's or journal entry's `locationId`
  and a meal's `date` need no column: a SQLite migration (v4 in `db/schema.ts`) forces one full pull per
  trip to fill them in, and deletes any mirrored synthetic link. The server still lists an item's place as a
  synthetic link (negative id) for old app versions; `applySnapshot` skips those, because the app reads
  `locationId` and a stored copy would show the place twice.
- **Writes.** `createEntity` turns a `LOCATION` link handed in for an own-place kind (`OWN_PLACE_KINDS` in
  `domain/mutations.ts`) into its `locationId`; `attachPlace` sets or replaces it (an item has one place);
  `bulkLinkPhotos` does the same for photos. Deleting a place clears it from the items that pointed at it,
  in the view and in the conflict baseline, because the server does that without touching their `updatedAt`.
- **Picker.** `components/PlacePicker.tsx` (used by every `location` field in `EntityForm`, and by each
  camera-roll moment) lists the trip's places as "name · city" or makes a new one. The pure parts, search
  ranking and `buildNewPlace`, live in `domain/places.ts`. A new place is an ordinary offline create: the
  city is the one typed, else `deriveCityFromAddress` (the server's parser, from shared), a spelling the
  trip already uses wins, and a place with no country borrows the trip's country for that city. Items point
  at the place's `local_<uuid>` until it syncs; `LOCATION` is rank 0 in `createRank` and `locationId` is a
  reference field for every kind that has one, so the id is remapped before the item is sent. The optional
  "Search online" button uses `GET /api/places/search` and needs a connection; everything else does not.
- **Places view.** Trip tab, "Places" chip (`components/CitiesList.tsx`, `useTripCities` in `lib/hooks.ts`,
  rows from `domain/cities.ts`). It replaces the old "By type > Locations" list.

### Backend surface used by the app

| Endpoint | Purpose | Code |
| -------- | ------- | ---- |
| `POST /api/auth/mobile/pairing-token` (auth) and `POST /api/auth/mobile/pair` | Mint and redeem a single-use QR pairing token that yields access + refresh tokens | `mobilePairing.service.ts`, `auth.controller.ts`, `auth/clientPlatform.ts` |
| `GET /api/trips/:tripId/mobile-sync[?since=]` | Whole-trip snapshot with the EntityLink graph; `since` returns a delta, but the `ids` lists always cover every row so deletions can be detected | `mobileSync.service.ts`, `mobile.routes.ts` |
| `POST /api/trips/:tripId/tracks/batch`, `GET /api/trips/:tripId/tracks` | Background route logging (batch upload; read one day's track) | `mobile.routes.ts`, `controllers/mobile.controller.ts`, `track.service.ts` |
| `POST /api/trips/:tripId/photos/infer-locations` | Place photos on the map from EXIF/track | `mobile.routes.ts`, `track.service.ts` |
| `POST /api/trips/:tripId/expenses/parse-receipt` | Receipt scanning | `mobile.routes.ts`, `receipt.service.ts` |
| `POST/DELETE /api/push/mobile-token` | Expo push token registration | `push.routes.ts`, `controllers/mobile.controller.ts`, `pushNotification.service.ts` |
| `GET /api/places/food`, `GET /api/places/search`, `/api/trips/:tripId/food-log` | Food tab: nearby search (Overpass), place lookup (Nominatim), food log | `places.routes.ts`, `nearbyFood.service.ts`, `placeSearch.service.ts`, `foodLog.service.ts` |

Gotchas:

- Mobile sync returns rows with **Prisma column names** (`scheduledStart`), not the web API's
  aliased response shapes (`departureTime`). The SQLite mirror is keyed on the schema.
- Native clients send `X-Client-Platform: mobile` (`auth/clientPlatform.ts`): auth endpoints then
  return the refresh token in the JSON body and set no cookies. Bearer-only requests skip CSRF
  (`security/csrf.ts`); the mobile token-exchange endpoints are explicit CSRF exemptions.
- Adding a synced entity means touching, in order: Prisma model → `mobileSync.service.ts` →
  `mobile/src/db/schema.ts` (new SQLite migration) → `mobile/src/sync/{payloads,engine,outbox}.ts`
  (flush order matters: parents before children, links last) → `mobile/src/domain/mutations.ts`.
