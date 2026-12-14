# Google Photos Integration Plan

> **As built:** imports are stored with `source: 'local'`, and `googlePhotosId` records where they came from. There is no `'google_photos'` source, and `photos_source_check` still allows only `'local'` and `'immich'`. Google's `createTime` sets the date; EXIF is used only when it is missing.
>
> **Changed since:** sign-in and credentials moved to a Google account shared with Drive backups: `googleAuth.service.ts`, `/api/google-auth/*`, the `google_oauth_*` columns and the redirect URI `<BASE_URL>/api/google-auth/callback`. Where this plan mentions `googlePhotosAuth`, `/api/google-photos/auth/*` or `GooglePhotosSettings`, see the [Google Drive backup plan](GOOGLE_DRIVE_BACKUP_PLAN.md).

This document outlines the implementation plan for optionally connecting Google Photos as a photo import source in Travel Life, aligned with the current codebase architecture (`user_integrations`, `security/encryption.ts`, `SettingsPanel`, `PhotoUpload`) and Google's Photos Picker API.

## Executive Summary

**Goal**: Let users optionally connect their Google Photos account in Settings, pick photos using Google's Photos Picker UI, and import them into trips alongside local uploads and Immich.

**Key Design Decisions**:

- **Per-user OAuth credentials in Settings**: Each user enters their own Google Cloud OAuth 2.0 Client ID and Client Secret in Settings → Integrations. No server-wide Google Photos env vars are required (the backend computes the redirect URI from `BASE_URL`). All secrets and OAuth tokens are encrypted at rest in `user_integrations` via `backend/src/security/encryption.ts`.
- **Google Photos Picker API**: Uses `https://www.googleapis.com/auth/photospicker.mediaitems.readonly` (required since Google removed broad Library API read scopes in April 2025).
- **Download and store locally on import**: Because Picker API `baseUrl` values and sessions expire (~60 minutes) and cannot be refreshed once the session expires, Travel Life downloads picked photos on import, generates local thumbnails with `sharp`, extracts EXIF metadata with `exifr`, and stores them under `uploads/` just like local uploads. Photos work forever, work offline (PWA + mobile companion), and are included in backups.
- **Deduplication**: Each imported `Photo` stores `googlePhotosId` with a unique `(tripId, googlePhotosId)` constraint so re-importing the same photo into a trip is skipped cleanly.

---

## Phase 1: User Setup in Google Cloud Console (External)

Documented directly in the Settings panel's collapsible setup guide and in `docs/guides/`:

1. Create or select a project in [Google Cloud Console](https://console.cloud.google.com/).
2. Enable the **Google Photos Picker API**.
3. Configure the **OAuth consent screen** (External → Testing mode is sufficient for personal/self-hosted use; add your own Google account as a Test User — no Google app verification needed for personal testing mode, though refresh tokens in Testing mode expire after 7 days unless published).
4. Add scope: `https://www.googleapis.com/auth/photospicker.mediaitems.readonly`.
5. Create an **OAuth 2.0 Client ID** (Web application) and register the exact Authorized Redirect URI displayed in Travel Life Settings:
   - Development: `http://localhost:5000/api/google-photos/auth/callback`
   - Production: `<BASE_URL>/api/google-photos/auth/callback`
6. Paste the **Client ID** and **Client Secret** into Travel Life → Settings → Integrations → Google Photos, save, and click **Connect Google Photos**.

---

## Phase 2: Database Schema & Migration

### 2.1 `UserIntegrations` Model (`backend/prisma/schema.prisma`)

Per migration `20261124000000_split_user_table`, all third-party credentials live in `user_integrations` (accessed exclusively through `backend/src/services/_shared/userSettings.ts`) so ordinary user queries never load secrets.

```prisma
model UserIntegrations {
  // Existing fields...

  // Google Photos OAuth (client secret and tokens encrypted via security/encryption.ts)
  googlePhotosClientId     String?   @map("google_photos_client_id") @db.VarChar(500)
  googlePhotosClientSecret String?   @map("google_photos_client_secret") @db.Text
  googlePhotosAccessToken  String?   @map("google_photos_access_token") @db.Text
  googlePhotosRefreshToken String?   @map("google_photos_refresh_token") @db.Text
  googlePhotosTokenExpiry  DateTime? @map("google_photos_token_expiry")
  googlePhotosConnected    Boolean   @default(false) @map("google_photos_connected")
}
```

### 2.2 `Photo` Model (`backend/prisma/schema.prisma`)

```prisma
model Photo {
  // Existing fields...
  source         String  @default("local") @db.VarChar(50) // 'local', 'immich', or 'google_photos'
  googlePhotosId String? @map("google_photos_id") @db.VarChar(255)

  @@unique([tripId, immichAssetId])
  @@unique([tripId, googlePhotosId])
}
```

### 2.3 Migration & PostgreSQL `CHECK` Constraint

> **Important**: Migration `20261126000000_add_vocabulary_checks` added a database-level `CHECK` constraint `photos_source_check` restricting `photos.source` to `('local', 'immich')`. The new migration MUST drop and recreate `photos_source_check` to include `'google_photos'`:

```sql
ALTER TABLE "photos" DROP CONSTRAINT IF EXISTS "photos_source_check";
ALTER TABLE "photos" ADD CONSTRAINT "photos_source_check"
  CHECK ("source" IN ('local', 'immich', 'google_photos'));
```

### 2.4 Backup / Restore Updates (`backend/src/services/backup.service.ts`)

- Follow the existing `openrouteserviceApiKey` / `immichApiKey` pattern for `UserIntegrations` (never restore plaintext OAuth tokens across instances; null out Google Photos OAuth fields on restore defaults).
- Preserve `googlePhotosId` on exported and restored `Photo` records so deduplication survives backup/restore.

---

## Phase 3: Backend — Credentials & OAuth 2.0 Flow

### 3.1 New & Updated Files

| File | Purpose |
| ---- | ------- |
| `backend/src/types/googlePhotos.types.ts` | Zod schemas & TypeScript types for credentials, Picker sessions, and import payloads |
| `backend/src/services/googlePhotosAuth.service.ts` | Per-user credential storage, PKCE + HMAC-signed `state`, token exchange, auto-refresh, revoke |
| `backend/src/services/googlePhotos.service.ts` | Google Photos Picker API client, session validation, thumbnail proxy, authenticated media download |
| `backend/src/controllers/googlePhotos.controller.ts` | Thin HTTP controllers (no business logic) |
| `backend/src/routes/googlePhotos.routes.ts` | Express routes mounted at `/api/google-photos` |
| `backend/src/services/photo.service.ts` | Add `importGooglePhotosBatch()` reusing local upload image processing (`sharp`, `exifr`, `uploads/`) |

### 3.2 Routes (`/api/google-photos`)

```text
GET    /api/google-photos/settings                # Connection & credential status (never returns secrets/tokens)
PUT    /api/google-photos/settings                # Save/clear per-user Client ID and Client Secret
POST   /api/google-photos/auth/url                # Generate Google OAuth URL (PKCE S256 + signed state)
GET    /api/google-photos/auth/callback           # Public OAuth callback (validates state, exchanges code, redirects to Settings)
POST   /api/google-photos/auth/disconnect         # Revoke token at Google and clear stored tokens
POST   /api/google-photos/picker/session          # Create Picker API session
GET    /api/google-photos/picker/session/:id      # Poll Picker session status
DELETE /api/google-photos/picker/session/:id      # Delete/cleanup Picker session when done
GET    /api/google-photos/picker/session/:id/items # List picked media items (paginated)
GET    /api/google-photos/picker/preview          # Proxy short-lived Picker thumbnail for preview grid
POST   /api/google-photos/import                  # Download picked items locally & create Photo records for a trip
```

### 3.3 Security & Token Handling

- **Encryption at rest**: Encrypt `googlePhotosClientSecret`, `googlePhotosAccessToken`, and `googlePhotosRefreshToken` with `encryptSecret()` and decrypt only at request time with `decryptSecret()` (`backend/src/security/encryption.ts`).
- **OAuth `state` & PKCE**: Generate a short-lived (10 min), HMAC-SHA256-signed `state` token containing `{ userId, nonce, exp }` (or store `{ userId, codeVerifier, expiresAt }` in an in-memory TTL map keyed by random 32-byte `state`). Use PKCE (`S256`) on every authorization request.
- **Callback redirect**: Because `/api/google-photos/auth/callback` is hit via browser redirect from Google, it does not carry the `Authorization` bearer header — identity comes strictly from the verified one-time `state`. After storing tokens, redirect to `${config.frontendUrl}/settings?tab=integrations&google_photos=connected` (or `google_photos=error&reason=...`).
- **Token refresh**: `getValidAccessToken(userId)` refreshes automatically when within 5 minutes of `googlePhotosTokenExpiry`. If Google returns `invalid_grant` (e.g., revoked or 7-day Testing-mode refresh expiry), mark `googlePhotosConnected = false`, clear tokens, and throw a clear 401 `AppError` prompting the user to reconnect.
- **SSRF & Bearer-token leak guard**: When downloading media or proxying Picker preview thumbnails from a Google `baseUrl`, strictly validate that the URL scheme is `https:` and hostname matches Google's photo CDN allowlist (`*.googleusercontent.com`) before sending the `Authorization: Bearer <accessToken>` header. Never forward the Bearer token to any other host.

---

## Phase 4: Backend — Picker API & Local Download Import

### 4.1 Picker Session Lifecycle

1. `POST https://photospicker.googleapis.com/v1/sessions` → returns `{ id, pickerUri, pollingConfig, expireTime, mediaItemsSet }`.
2. `GET https://photospicker.googleapis.com/v1/sessions/{sessionId}` → polled by frontend at `pollingConfig.pollInterval` until `mediaItemsSet === true`.
3. `GET https://photospicker.googleapis.com/v1/mediaItems?sessionId={sessionId}&pageSize=100` → returns picked `mediaItems` (each with `id`, `createTime`, `type`, `mediaFile: { baseUrl, mimeType, filename, mediaFileMetadata }`).
4. `DELETE https://photospicker.googleapis.com/v1/sessions/{sessionId}` → called after import completes or user cancels.

### 4.2 Local Download & Storage Pipeline (`importGooglePhotosBatch`)

When the user confirms import into a trip (`tripId`, `sessionId`, optional `locationId`, optional `caption`):

1. Verify user has edit permission on `tripId` (using existing trip permission helper in `photo.service.ts`).
2. Fetch all picked items for `sessionId` server-side (don't trust client-supplied `baseUrl`s!).
3. Query existing `googlePhotosId` values for `tripId` to skip duplicates cleanly.
4. For each new item (with bounded concurrency, e.g., 3 at a time):
   - **Images (`type === 'PHOTO'`)**: Download `${baseUrl}=d` (original quality with EXIF) with `Authorization: Bearer` header, enforce `MAX_FILE_SIZE` stream limit, save to `uploads/photos/`, generate thumbnail in `uploads/thumbnails/` via `sharp`, extract EXIF (`takenAt`, `latitude`, `longitude`) via `exifr` (falling back to Google's `createTime` if EXIF has no timestamp).
   - **Videos (`type === 'VIDEO'`)**: In MVP, support videos up to `MAX_FILE_SIZE` via `${baseUrl}=dv` (or skip with a clear per-item warning if oversized / still processing).
   - Insert `Photo` record with `source: 'google_photos'`, `googlePhotosId: item.id`, `localPath`, `thumbnailPath`, `mediaType`, `takenAt`, `latitude`, `longitude`, `locationId`, `caption`.
5. Delete the Picker session on Google once import succeeds.
6. Return `{ imported: Photo[], skippedDuplicates: number, failed: Array<{ id, filename, reason }> }`.

> **Why local storage wins**: Unlike Immich (which is self-hosted and permanent), Google Photos Picker URLs expire in 60 minutes and cannot be re-fetched after the session ends. Downloading on import means Travel Life's existing photo gallery, lightbox, map view, auto-link, PWA offline cache, mobile companion sync, and backup/restore all work identically to local uploads with zero special-case serving paths!

---

## Phase 5: Frontend — Settings UI

### 5.1 `GooglePhotosSettings.tsx`

Add to `frontend/src/components/settings/IntegrationsSection.tsx` right next to `ImmichSettings`, using the shared `SettingsPanel` component (matching the collapsible row style and `docs/guides/VOICE_AND_TONE.md`):

- **Status badge**: `Connected`, `Configured (not connected)`, or `Not set up`.
- **Credential fields**:
  - Google OAuth Client ID (text input)
  - Google OAuth Client Secret (masked password input with show/hide toggle, placeholder showing "Saved" when set)
  - Read-only **Authorized Redirect URI** field with a one-click Copy button
  - Save / Clear credentials buttons
- **Connection actions**:
  - **Connect Google Photos** (enabled once Client ID + Secret are saved; requests `/api/google-photos/auth/url` and redirects to Google)
  - **Disconnect** (with `useConfirmDialog` confirmation; revokes & clears tokens while keeping Client ID/Secret if user wants to reconnect, plus option to clear credentials)
- **Collapsible setup guide** (`<details>`): Step-by-step instructions for Google Cloud Console (enable Photos Picker API, add redirect URI, Testing mode note about 7-day refresh token expiry).
- **Callback toast handling**: When redirected back to `/settings?tab=integrations&google_photos=connected|error`, show a toast and strip the query param from the URL.

---

## Phase 6: Frontend — Photo Picker & Import UI

### 6.1 `GooglePhotosBrowser.tsx` & `PhotoUpload.tsx`

Integrate into `frontend/src/components/PhotoUpload.tsx` alongside `ImmichBrowser`:

- Show a **"Import from Google Photos"** button/tab when `googlePhotosConnected` is true (or a subtle link to Settings when not connected).
- **Flow**:
  1. User clicks **Open Google Photos Picker**.
  2. Frontend calls `POST /api/google-photos/picker/session` and opens `session.pickerUri + '/autoclose'` in a new tab (with a fallback clickable link in case a popup blocker intercepts `window.open`).
  3. Frontend polls `GET /api/google-photos/picker/session/:id` using `pollingConfig.pollInterval` (with a Cancel button that cleans up the session).
  4. Once `mediaItemsSet === true`, frontend fetches picked items and displays a preview grid (thumbnails loaded through `/api/google-photos/picker/preview` so no token touches the browser), flagging any items already imported into this trip.
  5. User optionally selects a place (`PlacePicker`) and caption, then clicks **Import N photos**.
  6. Progress indicator runs while `POST /api/google-photos/import` downloads and saves the photos; on completion, invalidates photo queries (`onPhotoUploaded()`), shows summary toast (e.g., "Imported 12 photos (2 already in this trip)"), and closes the picker.

### 6.2 Frontend Service & Types

- `frontend/src/services/googlePhotos.service.ts` (using unwrapped `lib/axios.ts` conventions)
- `frontend/src/types/googlePhotos.ts`

---

## Phase 7: Testing & Documentation

### 7.1 Backend Tests (Jest)

- `googlePhotosAuth.service.test.ts`: Encrypt/decrypt credentials, PKCE + state generation/validation, expired/tampered state rejection, token refresh before expiry, `invalid_grant` disconnect handling, revoke flow.
- `googlePhotos.service.test.ts`: Picker session creation/polling/listing, CDN hostname allowlist enforcement (rejects non-Google `baseUrl` SSRF attempts), download size cap enforcement.
- `photo.service.test.ts`: `importGooglePhotosBatch` deduplication, EXIF extraction fallback to `createTime`, trip permission checks.
- **Real PostgreSQL smoke test**: Verify migration applies cleanly and `photos_source_check` accepts `'google_photos'` while still rejecting invalid sources.

### 7.2 Frontend Tests (Vitest)

- `GooglePhotosSettings.test.tsx`: Save credentials, copy redirect URI, connect redirect, disconnect confirmation, callback query-param toast handling.
- `GooglePhotosBrowser.test.tsx`: Session creation, polling until `mediaItemsSet`, popup-blocked fallback link, duplicate badge display, import trigger and cancellation.

### 7.3 Documentation Updates

- Update `docs/architecture/FEATURE_MAP.md`
- Update `docs/architecture/DATABASE_SCHEMA.md`
- Update `CHANGELOG.md` under `## [Unreleased]`

---

## Implementation Order

1. **Schema & migration** (`UserIntegrations`, `Photo.googlePhotosId`, `photos_source_check`, `backup.service.ts`)
2. **Backend OAuth & settings** (`googlePhotosAuth.service.ts`, routes, controllers, tests)
3. **Backend Picker & local download import** (`googlePhotos.service.ts`, `photo.service.ts`, tests)
4. **Frontend Settings UI** (`GooglePhotosSettings.tsx`, `IntegrationsSection.tsx`, callback handling)
5. **Frontend Picker & `PhotoUpload` integration** (`GooglePhotosBrowser.tsx`, `PhotoUpload.tsx`)
6. **End-to-end verification & documentation updates**
