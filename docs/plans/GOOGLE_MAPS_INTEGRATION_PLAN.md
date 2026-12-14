# Google Maps Integration Plan

> **As built:** routing uses the trip owner's provider and keys (`getRoutingContextForTrip`), not a `userId` passed to `calculateRoute`. Place search goes through the backend only for people who chose Google; everyone else still calls Nominatim from the browser.

This document outlines the implementation plan for optionally connecting Google Maps in Travel Life — covering **place search & geocoding**, **routing & travel times**, **interactive map display**, and **importing saved places / Google Maps links & Takeout** — while keeping open-source providers (OSM/CARTO, Nominatim, OpenRouteService) as the zero-config default.

## Executive Summary

**Goal**: Let users optionally enter their own Google Maps API key in Settings and independently enable Google Maps for:

1. **Place search & geocoding** (Google Places API (New) + Geocoding API)
2. **Routing & travel times** (Google Routes API v2)
3. **Interactive map display** (Google Map Tiles API rendered inside Travel Life's existing Leaflet maps via `AppTileLayer`)
4. **Importing saved places** (Google Takeout GeoJSON/CSV exports and Google Maps place URLs)

**Key Design Decisions**:

- **Per-user API key in Settings, never exposed to the browser**: Each user stores their own Google Maps API key in Settings → Integrations (`user_integrations.google_maps_api_key`, encrypted at rest via `backend/src/security/encryption.ts`). All Google API calls — including Geocoding, Places, Routes, and 2D Map Tiles — are proxied through the backend so the user's API key never leaves the server.
- **Google Map Tiles API inside Leaflet (no 12-component rewrite)**: Travel Life already routes all 12+ maps (`TripMap`, `AgendaMap`, `ComparisonMap`, `RoutePlannerMap`, `LocationSearchMap`, `PlacesVisitedMap`, `PhotosMapView`, `YearInReviewPage`, `CompanionDossierPage`, etc.) through `AppTileLayer.tsx` + `useMapTiles.ts`. Serving Google's official **Map Tiles API (2D Tiles)** through a backend tile proxy upgrades every map in the app to Google Maps (`roadmap`, `satellite`, `terrain`, `hybrid`, plus dark-mode roadmap) without rewriting Leaflet components or breaking marker clustering, `RouteReplayPlayer`, `RecordedRouteLayer`, `MapTouchGuard`, or print maps.
- **Independent provider toggles + graceful fallback**: Users can enable Google for any combination of Maps, Geocoding, and Routing independently. If a Google call fails (quota, missing API enablement, network error), the backend logs the error and falls back cleanly to OSM/Nominatim/OpenRouteService/Haversine.

---

## Phase 1: Database Schema & Migration

### 1.1 `UserIntegrations` (`backend/prisma/schema.prisma`)

Secrets live in `user_integrations` (split from `users` in `20261124000000_split_user_table`, accessed via `backend/src/services/_shared/userSettings.ts`):

```prisma
model UserIntegrations {
  // Existing fields...
  googleMapsApiKey String? @map("google_maps_api_key") @db.VarChar(500) // encrypted via security/encryption.ts
}
```

### 1.2 `UserPreferences` (`backend/prisma/schema.prisma`)

Provider preferences live in `user_preferences` and are returned on the auth session payload so the frontend (`useMapTiles`, `geocoding.service`, etc.) knows the active providers immediately:

```prisma
model UserPreferences {
  // Existing fields...
  mapProvider       String @default("openstreetmap") @map("map_provider") @db.VarChar(30) // 'openstreetmap' | 'google'
  googleMapType     String @default("roadmap") @map("google_map_type") @db.VarChar(20) // 'roadmap' | 'satellite' | 'terrain' | 'hybrid'
  geocodingProvider String @default("nominatim") @map("geocoding_provider") @db.VarChar(30) // 'nominatim' | 'google'
  routingProvider   String @default("openrouteservice") @map("routing_provider") @db.VarChar(30) // 'openrouteservice' | 'google'
}
```

Add PostgreSQL `CHECK` constraints in the migration matching `20261126000000_add_vocabulary_checks` for each of these 4 columns.

### 1.3 `RouteCache` (`backend/prisma/schema.prisma`)

Differentiate cached routes by provider so switching between OpenRouteService and Google Routes never serves mismatched geometry or durations:

```prisma
model RouteCache {
  // Existing fields...
  provider String @default("openrouteservice") @db.VarChar(30) // 'openrouteservice' | 'google'

  @@unique([fromLat, fromLon, toLat, toLon, profile, provider], name: "route_cache_coords_profile_provider_unique")
  @@map("route_cache")
}
```

### 1.4 `Location` (`backend/prisma/schema.prisma`)

Optional Place ID for deduplicating Google Takeout / Google Maps URL imports and future place enrichment:

```prisma
model Location {
  // Existing fields...
  googlePlaceId String? @map("google_place_id") @db.VarChar(255)

  @@index([tripId, googlePlaceId])
}
```

### 1.5 Backup / Restore (`backend/src/services/backup.service.ts`)

- Export/restore the 4 new `UserPreferences` columns and `Location.googlePlaceId`.
- Handle `UserIntegrations.googleMapsApiKey` identically to `openrouteserviceApiKey` (never expose in UI; null out in restore defaults when absent).

---

## Phase 2: Backend — Settings & Validation Endpoints

Extend `backend/src/services/user.service.ts`, `user.controller.ts`, and `user.routes.ts` following `openrouteservice-settings`:

```text
GET    /api/users/google-maps-settings        # Returns { apiKeySet, mapProvider, googleMapType, geocodingProvider, routingProvider }
PUT    /api/users/google-maps-settings        # Encrypts & stores API key (if provided), updates provider preferences
DELETE /api/users/google-maps-settings/key    # Clears API key and resets providers to open-source defaults
POST   /api/users/google-maps-settings/test   # Probes enabled APIs (Geocoding, Places, Routes, Map Tiles) and reports status per API
```

- **Key encryption**: `encryptSecret()` / `decryptSecret()` from `backend/src/security/encryption.ts`.
- **Test connection endpoint**: Runs minimal, low-cost probes against the user's saved (or submitted) API key and returns a checklist:
  - `{ geocoding: 'ok' | 'denied' | 'error', places: ..., routes: ..., mapTiles: ... }`
  - Helps users immediately see if they forgot to enable one of the APIs or enable billing in Google Cloud Console.

---

## Phase 3: Backend & Frontend — Place Search & Geocoding

Currently `frontend/src/services/geocoding.service.ts` calls public `nominatim.openstreetmap.org` directly from the browser, and `backend/src/services/placeSearch.service.ts` calls Nominatim for mobile nearby-food search.

### 3.1 Unified Backend Geocoding Service (`backend/src/services/geocoding.service.ts`)

Create a provider abstraction on the backend:

```typescript
export interface NormalizedGeocodeResult {
  placeId: string;
  googlePlaceId?: string;
  name: string;
  displayName: string;
  latitude: number;
  longitude: number;
  address?: {
    road?: string;
    city?: string;
    state?: string;
    country?: string;
    countryCode?: string; // ISO 3166-1 alpha-2 uppercase
    postcode?: string;
  };
  categoryHint?: string;
}

export interface GeocodingProvider {
  searchPlaces(query: string, options?: { limit?: number; biasLat?: number; biasLng?: number }): Promise<NormalizedGeocodeResult[]>;
  reverseGeocode(lat: number, lon: number): Promise<NormalizedGeocodeResult | null>;
}
```

**Implementations**:

- `NominatimGeocodingProvider`: Calls configured `NOMINATIM_URL` / `PLACE_SEARCH_URL` with proper `User-Agent` and in-memory TTL cache.
- `GoogleGeocodingProvider`:
  - `searchPlaces`: Calls **Places API (New)** `POST https://places.googleapis.com/v1/places:searchText` with a minimal `X-Goog-FieldMask` (`places.id,places.displayName,places.formattedAddress,places.location,places.addressComponents,places.primaryType`) to stay on the lowest billing SKU (Essentials/Pro).
  - `reverseGeocode`: Calls **Geocoding API** `GET https://maps.googleapis.com/maps/api/geocode/json?latlng=lat,lon&key=...` and maps `address_components` (`locality`, `administrative_area_level_1`, `country` short_name) to `NormalizedGeocodeResult`.
- **Fallback**: If the user has `geocodingProvider === 'google'` and a key is set, use Google; on HTTP 403/429/5xx, log a warning and fall back to Nominatim (returning a `fallbackUsed: true` flag so the UI can optionally show a subtle notice).

### 3.2 Backend Routes (`/api/geocoding`)

```text
GET /api/geocoding/search?q=...&limit=5&lat=...&lng=...
GET /api/geocoding/reverse?lat=...&lng=...
```

Protected by authentication and rate-limited (`EXTERNAL_API_RATE_LIMIT_MAX`). Also wire `backend/src/services/placeSearch.service.ts` to use the same provider selection when `userId` is passed.

### 3.3 Frontend `geocoding.service.ts`

Update `frontend/src/services/geocoding.service.ts` to call `/api/geocoding/search` and `/api/geocoding/reverse` (mapping to the existing `GeocodingResult` shape so `LocationSearchMap.tsx`, `PlaceFormModal`, `ActivityManager`, `LodgingManager`, and `TransportationManager` work with zero regressions).

---

## Phase 4: Backend — Routing & Travel Times (Google Routes API v2)

### 4.1 Refactor `backend/src/services/routing.service.ts`

Introduce a `RoutingProvider` interface and accept an optional `userId` in `calculateRoute(from, to, profile, userId?)`:

```typescript
export interface RoutingProvider {
  readonly name: 'openrouteservice' | 'google';
  calculateRoute(
    from: RouteCoordinates,
    to: RouteCoordinates,
    profile: 'driving-car' | 'cycling-regular' | 'foot-walking'
  ): Promise<{ distance: number; duration: number; geometry?: number[][] }>;
}
```

**`GoogleRoutesProvider`** (`backend/src/services/googleRoutes.service.ts`):

- Calls **Google Routes API v2**: `POST https://routes.googleapis.com/directions/v2:computeRoutes` (the modern replacement for the legacy Directions API).
- Header `X-Goog-Api-Key: <decryptedKey>` and minimal `X-Goog-FieldMask: routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline` (Routes Basic SKU).
- Profile mapping:
  - `driving-car` → `DRIVE`
  - `cycling-regular` → `BICYCLE`
  - `foot-walking` → `WALK`
- Decodes Google's encoded polyline into `[longitude, latitude][]` to match the existing GeoJSON coordinate format expected by `RouteCache` and `TripMap` / `RoutePlannerMap`.
- Converts `distanceMeters / 1000` → km and `duration` (`"1234s"`) → minutes.

### 4.2 Provider Resolution & Fallback Chain

1. Check `RouteCache` for `(fromLat, fromLon, toLat, toLon, profile, activeProvider)`.
2. If `routingProvider === 'google'` and user has `googleMapsApiKey`: call `GoogleRoutesProvider` → cache under `provider: 'google'`.
3. On failure (or when `routingProvider === 'openrouteservice'`): try `OpenRouteServiceProvider` (using per-user ORS key or env fallback) → cache under `provider: 'openrouteservice'`.
4. Final fallback: Haversine straight-line distance & estimated duration (existing behavior).

Update callers of `routingService.calculateRoute(...)` (route planner legs, travel time alerts, transportation distance calculation) to pass `userId`.

---

## Phase 5: Interactive Map Display (Google Map Tiles API in Leaflet)

### 5.1 Why Map Tiles API + `AppTileLayer` Instead of Rewriting 12+ Maps

Travel Life currently uses `react-leaflet` across 12+ components (`TripMap`, `AgendaMap`, `ComparisonMap`, `RoutePlannerMap`, `LocationSearchMap`, `PlacesVisitedMap`, `PhotosMapView`, `YearInReviewPage`, `CompanionDossierPage`, `PublicTripPage`, `RouteReplayPlayer`, `RecordedRouteLayer`). Every single one renders its basemap through `frontend/src/components/AppTileLayer.tsx` → `useMapTiles.ts`.

Using Google's official **Map Tiles API (2D Tiles)**:

- Requires **zero rewrites** of existing Leaflet markers, polylines, popups, marker clusters, touch guards, or print layouts.
- Keeps the user's Google Maps API key **100% on the backend** (never shipped in JS bundles or browser requests).
- Supports `roadmap`, `satellite`, `terrain`, and `hybrid` (satellite + road/label overlay), plus a dark-mode JSON style for `roadmap` when Travel Life's dark theme is active.

### 5.2 Backend Tile Session & Proxy (`backend/src/services/googleMapTiles.service.ts`)

1. **Session management**: Call `POST https://tile.googleapis.com/v1/createSession?key=<apiKey>` with `{ mapType, language: 'en-US', region: 'US', styles? }`. Google returns a `session` token valid for ~2 weeks. Cache the session token per `(userId, mapType, darkMode)` in memory and refresh automatically before expiry or on 400/403.
2. **Tile proxy route**:
   - `GET /api/maps/google/tiles/:mapType/:theme/:z/:x/:y` (authenticated via httpOnly cookie / session so `<img>` tile requests from Leaflet work natively without exposing the API key).
   - Streams `https://tile.googleapis.com/v1/2dtiles/${z}/${x}/${y}?session=${session}&key=${apiKey}` with `Cache-Control: private, max-age=3600` (short-lived browser memory cache only, respecting Google ToS).
   - On error (invalid key / quota exceeded), returns 502 so `AppTileLayer` can fall back cleanly to OSM/CARTO and notify the user once.

### 5.3 Frontend `useMapTiles.ts` & `AppTileLayer.tsx`

- Update `useMapTiles()` to check `user.mapProvider === 'google'` (and `user.googleMapsApiKeySet`).
- When active, return:
  - `url: '/api/maps/google/tiles/${googleMapType}/${theme}/{z}/{x}/{y}'`
  - `attribution: 'Map data © Google'` (plus Google watermark badge as required by Google Map Tiles API branding guidelines).
  - `maxZoom: 20`
- **PWA / Offline Tile Caching (`MapCachePreview.tsx` & `sw.ts`)**: Google Map Tiles API terms prohibit permanent offline tile caching. Explicitly exclude `/api/maps/google/tiles/*` from service worker persistent caching, and have `MapCachePreview` download OSM/CARTO tiles for offline trip use with a clear note ("Offline maps use OpenStreetMap tiles").
- **Public shared trips (`PublicTripPage.tsx`)**: Unauthenticated public viewers always render OSM/CARTO tiles so a trip owner's personal Google Maps API key is never billed by anonymous traffic.

---

## Phase 6: Importing Google Maps Saved Places & Links

### 6.1 Google Takeout Import (Saved Lists)

Users can export their Google Maps saved places from [Google Takeout](https://takeout.google.com/) (selecting **Maps (your places)** and/or **Saved**):

1. **GeoJSON format** (`Saved Places.json` from Maps (your places)):
   - Contains `FeatureCollection` with `geometry.coordinates` (`[lng, lat]`) and `properties`: `Title` / `location.name`, `location.address`, `location.country_code`, `Google Maps URL`, `Published` date.
   - Works **even without a Google Maps API key** (coordinates are already in the file)!
2. **CSV format** (`Favorites.csv`, `Want to go.csv`, custom lists from Takeout → Saved):
   - Columns: `Title`, `Note`, `URL`, `Tags`, `Comment`.
   - Extracts place name, note, and Google Maps URL; parses embedded coordinates or Place ID from the URL when present, and optionally resolves missing coordinates via the active Geocoding/Places provider (Google Places when connected, or Nominatim).

**Backend endpoint**:

- `POST /api/trips/:tripId/locations/import/google-takeout` (multipart file upload `.json` / `.geojson` / `.csv` with preview step: `?dryRun=true` returns parsed places + duplicate indicators before committing).

### 6.2 Google Maps Place URL Import

Users can paste any Google Maps link (`https://www.google.com/maps/place/...`, `https://maps.google.com/?q=...`, `https://maps.app.goo.gl/...`) into the Add Place modal or Saved Links:

- **SSRF-safe redirect resolution**: For `maps.app.goo.gl` short links, resolve redirects using the existing `security/integrationRequestGuard.ts` + `security/urlValidation.ts` manual redirect pattern (same pattern as `linkMetadata.service.ts`), verifying the final host is `google.com/maps` or `maps.google.com`.
- **Parsing**: Extract `@lat,lng` or `!3d<lat>!4d<lng>`, place name from `/place/<name>/`, and CID / Place ID when available.
- **Optional enrichment**: If the user has Google Maps connected, look up the place via Places API (New) to populate full address, city, country code, and category suggestion.
- **Backend endpoint**: `POST /api/geocoding/resolve-google-url` → returns a `NormalizedGeocodeResult` ready to pre-fill `PlaceFormModal`.

---

## Phase 7: Frontend — Settings & Import UI

### 7.1 `GoogleMapsSettings.tsx`

Add to `frontend/src/components/settings/IntegrationsSection.tsx` right next to `OpenRouteServiceSettings` and `MapsAppSettings`, using `SettingsPanel`:

- **API Key input**: Masked password input with show/hide toggle, Save, Clear, and **Test connection** button showing per-API status (Places, Geocoding, Routes, Map Tiles).
- **Independent feature toggles** (disabled until an API key is saved):
  - **Map display**: OpenStreetMap / CARTO vs. Google Maps (with map style selector: Roadmap, Satellite, Terrain, Hybrid)
  - **Place search & geocoding**: Nominatim vs. Google Places & Geocoding
  - **Routing & travel times**: OpenRouteService vs. Google Routes
- **Pricing & setup guide** (`<details>`):
  - Clear explanation of Google Maps Platform free monthly usage thresholds and how to set a daily quota cap / budget alert in Google Cloud Console.
  - Checklist of APIs to enable (only enable the ones you turn on): **Places API (New)**, **Geocoding API**, **Routes API**, **Map Tiles API**.

### 7.2 Import UI Entry Points

- **Trip Places tab**: Add **"Import from Google Maps"** button opening a modal with two tabs:
  - **Takeout file**: Drag-and-drop `.json` / `.csv` from Google Takeout → preview list with checkboxes, duplicate badges, and category mapping → Import into trip.
  - **Paste Google Maps link**: Paste a Google Maps URL → resolves coordinates/address → opens pre-filled `PlaceFormModal`.
- **Add Place modal (`PlaceFormModal`)**: Detect pasted Google Maps URLs in the search box and offer one-click resolution.

---

## Phase 8: Testing & Documentation

### 8.1 Backend Tests (Jest)

- `user.service.test.ts`: Google Maps settings CRUD, encryption/decryption of API key, reset providers on key deletion.
- `geocoding.service.test.ts`: Nominatim vs Google Places/Geocoding normalization, `address_components` → `city`/`countryCode` mapping, fallback to Nominatim on Google error.
- `routing.service.test.ts`: `GoogleRoutesProvider` request/polyline decoding, `RouteCache` separation by `provider`, fallback chain (Google → ORS → Haversine).
- `googleMapTiles.service.test.ts`: Session creation, caching, refresh on expiry, tile proxy headers.
- `googleMapsImport.service.test.ts`: Takeout GeoJSON parsing, Takeout CSV parsing, Google Maps URL coordinate extraction (`@lat,lng`, `!3d/!4d`), SSRF guard on short-link resolution, duplicate detection.
- **Real PostgreSQL smoke test**: Verify migration, `CHECK` constraints on `user_preferences`, and `route_cache` unique key update.

### 8.2 Frontend Tests (Vitest)

- `GoogleMapsSettings.test.tsx`: Save/clear API key, test-connection checklist rendering, toggling providers independently.
- `useMapTiles.test.ts` / `AppTileLayer.test.tsx`: Switches tile URL & attribution when `mapProvider === 'google'`; falls back for unauthenticated public pages.
- `GoogleTakeoutImportModal.test.tsx`: File upload preview, duplicate skipping, commit flow.

### 8.3 Documentation Updates

- Update `docs/architecture/FEATURE_MAP.md`
- Update `docs/architecture/DATABASE_SCHEMA.md`
- Update `docs/guides/ROUTING_SETUP.md` (add Google Maps Routes API section)
- Update `CHANGELOG.md` under `## [Unreleased]`

---

## Implementation Order

1. **Schema & migration** (`UserIntegrations`, `UserPreferences`, `RouteCache.provider`, `Location.googlePlaceId`, `CHECK` constraints, `backup.service.ts`)
2. **Backend settings & test-connection endpoint** (`user.service.ts`, routes, `GoogleMapsSettings.tsx`)
3. **Backend & frontend geocoding abstraction** (`geocoding.service.ts`, `placeSearch.service.ts`, frontend `geocoding.service.ts`)
4. **Backend routing abstraction** (`googleRoutes.service.ts`, `routing.service.ts`, `RouteCache` provider key)
5. **Interactive Google Map Tiles** (`googleMapTiles.service.ts`, tile proxy route, `useMapTiles.ts`, `AppTileLayer.tsx`, SW/offline exclusion)
6. **Google Takeout & URL import** (`googleMapsImport.service.ts`, import modal, `PlaceFormModal` URL detection)
7. **Tests & documentation updates**
