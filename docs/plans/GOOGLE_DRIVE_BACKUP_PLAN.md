# Google Drive Backup Integration Plan

**Base branch:** `main` (PR #311 is merged)
**Status:** Built 2026-12-13, not yet tried against the real Google services (see the [live checklist](#manual-live-verification-checklist)). Reviewed against the code and the Google documentation first; see [Review changes](#review-changes-2026-12-13)

This document designs an optional, per-user **Google Drive backup integration** for Travel Life—supporting manual backups, automatic per-user scheduled backups with retention, and one-click restore from Google Drive—while generalizing PR #311's Google Photos OAuth 2.0 + PKCE flow into a **single shared Google OAuth integration** with incremental authorization for both Google Photos and Google Drive.

## Review changes (2026-12-13)

What the review changed in the original design, and why:

| Change | Why |
| ------ | --- |
| Automatic backups carry an `owner` tag and retention only deletes files with this user's tag | `appProperties` are visible to everything that uses the same OAuth client. Two Travel Life accounts (or a dev and a production server) on one Google account would have permanently deleted each other's backups |
| The "access expired" push is sent by `googleAuth.service.ts`, not the scheduler | The refresh clears the tokens and sets `auth_expired` first, so the scheduler never saw a transition. If a Photos request found the expired grant, the cron query skipped the user and nobody was told |
| "Due" means "the latest scheduled time has passed and was not handled yet" | Comparing hours and calendar days skipped a day when the server was down around a late backup hour, and needed a separate weekly catch-up rule |
| `googleDriveLastScheduledAt` moves only on success, or when automatic backups are switched on | A temporary failure is retried the next hour, and switching the schedule on does not start an immediate backup |
| Only `invalid_grant` disconnects, and only if the stored refresh token is still the one that failed | Any HTTP 400 used to clear the tokens, and a late failure could wipe a connection the user had just renewed |
| A callback without a refresh token is an error | Keeping the old refresh token could pair it with another Google account |
| Partial consent keeps what was granted | Asking for Photos and Drive and getting one should connect that one |
| Google connection problems answer 409, and Drive rate limits 503 | The web client treats 401 as an expired Travel Life session, and repeats any request answered 429 up to four times, including a backup |
| A connection that loses Drive or Photos says so (`reason=drive_dropped` or `photos_dropped`), and losing Drive turns automatic backups off | Signing in with another Google account replaces the old grant; the schedule would have failed every hour with no explanation |
| The granted scopes stay on record after an expiry | Reconnecting one feature then asks for everything that was connected |
| A restore from a file takes the same per-user lock as Drive backups (`_shared/backupLock.ts`) | A backup running during a restore could leave trips out and still count as a success |
| Every upload is resumable; no multipart path | Google supports it for small files at the cost of one request, and it removes a second code path |
| The backup list is not limited to the saved folder id | A rebuilt server has no folder id, and that is when the list matters most |
| Download uses `externalApiLimiter` | The backup limiter allows 5 an hour in total, shared with local backups and restores |
| Dropped the partial index | `user_integrations` has one row per user; Prisma cannot model partial indexes and would report drift |
| Axios errors from Google are never logged or stored whole | They contain the bearer token |
| Added a clear message for a Google Drive API that is not enabled | It is the most likely setup mistake |

---

## 1. Executive Summary

### Goals (v1)

1. **Unified per-user Google OAuth in Settings**: Users configure **one** Google Cloud OAuth 2.0 Web Client (one Client ID, one Client Secret, one Authorized Redirect URI) in **Settings → Integrations → Google account** and authorize **Google Photos** and/or **Google Drive backups** using Google's incremental authorization (`include_granted_scopes=true`).
2. **Manual & scheduled backups**: Users can trigger an immediate backup to a visible `Travel Life Backups` folder in their Google Drive, or enable per-user automatic **daily** or **weekly** backups at a chosen hour in their own timezone—independent of the server-wide `BACKUP_SCHEDULE_ENABLED` disk backup setting.
3. **10-backup default retention (manual snapshots protected)**: Automatic backups are pruned to the newest `N` automatic backups (**default 10**, configurable `1–100`) via permanent delete to preserve Drive quota, while manual backups are never auto-deleted and user-triggered deletes go to Drive Trash.
4. **In-app browse, download, delete, and restore**: Users can inspect their Google Drive backups directly in **Settings → Backup and restore**, download any file locally, move unwanted backups to Drive Trash, or restore straight from Google Drive through the exact same HMAC-SHA256 verification and Zod validation pipeline used by local restores.
5. **Zero-config default preserved**: Local download/upload backups and optional `BACKUP_DIR` cron backups continue to work unchanged for users who do not connect Google Drive.

### Non-Goals for v1 (Deferred to v2)

- **Binary media backup (`uploads/photos/`, `uploads/covers/`, `uploads/avatars/`, `uploads/receipts/`)**: Existing Travel Life backups (`BACKUP_VERSION = '1.12.0'`) export all structured trip data and photo metadata/references, not binary uploads. Media sync is outlined as a compatible Phase 2 extension in [Section 9](#9-future-extensions-v2).
- **Client/passphrase encryption envelope**: v1 uploads the standard HMAC-signed `.json` backup so files downloaded directly from `drive.google.com` remain immediately restorable in Travel Life's existing file uploader. Optional passphrase-based AES-256-GCM encryption is outlined in [Section 9](#9-future-extensions-v2).
- **Shared/team Drive targets**: v1 targets the authenticated user's personal **My Drive**.

---

## 2. Architecture Overview

```mermaid
flowchart TD
    subgraph Frontend ["Frontend (React 19 + Settings)"]
        IS["Settings → Integrations\nGoogleAccountSettings.tsx\n(Shared OAuth for Photos + Drive)"]
        PU["PhotoUpload.tsx\nGooglePhotosBrowser.tsx"]
        BR["Settings → Backup and restore\nGoogleDriveBackupPanel.tsx"]
    end

    subgraph Backend ["Backend (Express + Prisma)"]
        GAR["googleAuth.routes.ts\n/api/google-auth/*"]
        GAC["googleAuth.controller.ts"]
        GAS["googleAuth.service.ts\nPKCE S256 · State Cookie · Incremental Scopes · Refresh Dedupe"]
        GPR["googlePhotos.routes.ts\n/api/google-photos/picker/* & /import"]
        GPS["googlePhotos.service.ts"]
        GDR["googleDrive.routes.ts\n/api/google-drive/*"]
        GDC["googleDrive.controller.ts"]
        GDSvc["googleDrive.service.ts\nFolder · Upload · List · Download · Prune"]
        GDSched["googleDriveScheduledBackup.service.ts"]
        CRON["config/cron.ts\nHourly Per-User Tick"]
        BKP["backup.service.ts + backupIntegrity.service.ts\ncreateBackup · signBackup · verifyAndParseBackup"]
        RST["restore.service.ts\nrestoreFromBackup"]
        PUSH["pushNotification.service.ts\nAuth-expiry / Failure Alerts"]
    end

    subgraph Storage ["Persistence & External APIs"]
        PG[("PostgreSQL\nuser_integrations")]
        GOAUTH["Google OAuth 2.0\naccounts.google.com / oauth2.googleapis.com"]
        GPHOTOS["Google Photos Picker API"]
        GDRIVE["Google Drive API v3\nwww.googleapis.com/drive/v3\nwww.googleapis.com/upload/drive/v3"]
    end

    IS --> GAR
    PU --> GPR
    BR --> GDR
    BR --> GAR
    GAR --> GAC
    GAC --> GAS
    GAS --> GOAUTH
    GAS --> PG
    GPR --> GPS
    GPS --> GAS
    GPS --> GPHOTOS
    GDR --> GDC
    GDC --> GDSvc
    GDSvc --> GAS
    GDSvc --> BKP
    GDSvc --> RST
    GDSvc --> GDRIVE
    CRON --> GDSched
    GDSched --> GDSvc
    GAS --> PUSH
    GDSched --> PUSH
```

---

## 3. Key Architectural Decisions & Trade-offs

### 3.1 Shared Google OAuth 2.0 + Incremental Authorization

Instead of duplicating OAuth credentials, redirect URIs, and token rows per Google service, PR #311's `backend/src/services/googlePhotosAuth.service.ts` is generalized into a single **`googleAuth.service.ts`** serving all OAuth-based Google integrations (Google Photos Picker and Google Drive Backups). **Google Maps** remains in its own `GoogleMapsSettings.tsx` panel because it authenticates with a Google Maps API key rather than OAuth 2.0.

**How incremental authorization works**:

- **One OAuth client & one callback**: Users save one Client ID & Secret and register a single Authorized Redirect URI (`<BASE_URL>/api/google-auth/callback`) in Google Cloud Console.
- **Least-privilege per feature**:
  - Connecting **Google Photos** requests only `https://www.googleapis.com/auth/photospicker.mediaitems.readonly`.
  - Connecting **Google Drive backups** requests only `https://www.googleapis.com/auth/drive.file`.
  - Connecting **both** (or adding the second feature later) passes `include_granted_scopes=true` on the authorization URL so Google merges the new scope onto the same user grant without dropping the existing one.
- **Authoritative scope tracking**:
  - On every OAuth callback, Travel Life persists the exact space-delimited `scope` returned by Google's token endpoint into `user_integrations.google_oauth_granted_scopes` (overwriting—never blindly unioning with—the previous value).
  - If the user unchecks the requested permission on Google's granular consent screen, the callback saves whatever was granted. If nothing requested was granted it saves nothing and redirects with `google_auth=error&reason=scope_not_granted`; if only part was, it redirects with `google_auth=connected&reason=scope_partial`.
  - If the user signs in with a *different* Google account during incremental consent, storing Google's authoritative `tokenData.scope` guarantees Travel Life accurately reflects only what the newly connected account actually authorized (and refreshes `googleOAuthAccountEmail` when `drive.file` is granted).
- **Single token refresh path**: `googleAuthService.getValidAccessToken(userId, requiredScope)` verifies that a refresh token exists *and* `googleOAuthGrantedScopes` contains `requiredScope`, with a single per-user `inFlightRefreshes` deduplication map shared across Photos and Drive.
- **Disconnect semantics**: Because Google's `/revoke` endpoint revokes the entire refresh token for the OAuth client, disconnecting revokes the shared Google account connection for all connected OAuth features. The confirmation dialog explicitly names every active feature (e.g., *"Google access is revoked for Google Photos and Google Drive backups. Imported photos and existing backups in Google Drive stay."*). Users who only want to pause Drive backups without disconnecting Photos simply toggle **Automatic backups** off.

### 3.2 OAuth Scope for Drive: `drive.file`

| Option | Scope | Visibility to User | Google App Verification | Verdict |
| ------ | ----- | ------------------ | ----------------------- | ------- |
| **`drive.file`** | `https://www.googleapis.com/auth/drive.file` | Visible in My Drive (`Travel Life Backups/`) | **Non-sensitive** (no CASA audit) | **Selected** |
| `drive.appdata` | `https://www.googleapis.com/auth/drive.appdata` | Hidden folder; user cannot download from `drive.google.com` | Non-sensitive | Rejected — breaks manual disaster recovery |
| Full `drive` | `https://www.googleapis.com/auth/drive` | Full read/write to all user Drive files | **Restricted** | Rejected — violates least privilege |

With `drive.file`, Travel Life can only access the folder and backup files it creates itself, while users can still browse `Travel Life Backups/` on `drive.google.com` and download a backup even if their self-hosted server is lost.

### 3.3 The 7-Day Refresh Token Trap in Google OAuth Testing Mode

> **Warning**: Google Cloud OAuth apps left in **External → Testing** mode expire refresh tokens after **7 days**. While acceptable for interactive Google Photos picking, this will silently break unattended scheduled Drive backups after a week.

**Design mitigations**:

1. **Unified setup guide clarity**: Clearly distinguish:
   - **Photos & manual Drive backups**: *External → Testing* mode (with yourself as a Test User) works immediately, with 7-day refresh token expiry.
   - **Scheduled automatic Drive backups**: Publish the OAuth consent screen to **In production** (personal Gmail; `drive.file` is a non-sensitive scope, so no security assessment is required. Google may show an unverified-app warning, which the owner can click past) or use **Internal** (Google Workspace).
2. **Explicit auth-expiry tracking & alerts**: When a token refresh returns `invalid_grant`, `googleAuthService` clears the shared OAuth tokens. If Drive was one of the granted scopes it also marks `googleDriveLastBackupStatus = 'auth_expired'`, displays a persistent warning banner in both **Settings → Backup and restore** and **Settings → Integrations**, and when automatic backups are on, sends a one-time alert via `pushNotificationService.sendToUser()` (`backend/src/services/pushNotification.service.ts`) if the user has Web Push or mobile push registered.

### 3.4 Backup Format, Upload Strategy & Integrity

- **Format**: Standard HMAC-SHA256 signed JSON produced by `backupService.createBackup()` (`backend/src/services/backup.service.ts`) + `signBackup()` (`backend/src/services/backupIntegrity.service.ts`) (`BACKUP_VERSION = '1.12.0'`).
  - Filename convention: `travel-life-backup-YYYY-MM-DD-HHmmss.json` (UTC timestamp prevents same-day manual + scheduled collisions while remaining chronologically sortable).
  - Drive metadata (`appProperties`):
    - `app: 'travel-life'`
    - `backupVersion: BACKUP_VERSION`
    - `backupKind: 'manual' | 'scheduled'`
    - `exportedAt: '<ISO-8601>'`
    - `tripCount: '<number>'`
    - `owner: '<32 hex characters>'` — an HMAC of the user id keyed with `JWT_SECRET`, so retention never touches another account's or another server's files
- **Upload protocol**: Google Drive **resumable upload** for every size: `POST ...?uploadType=resumable`, then one `PUT` of the whole file to the returned session URI. The URI must start with `https://www.googleapis.com/`, and redirects are never followed. Backups over `100 MB` are refused, because restore could not read them back.
- **Restore integrity & disaster recovery**:
  - Extract the HMAC verification block from `backend/src/controllers/backup.controller.ts` into `verifyAndParseBackup()` in `backend/src/services/backupIntegrity.service.ts`.
  - Both local uploads (`POST /api/backup/restore`) and Drive restores (`POST /api/google-drive/backups/:fileId/restore`) call `verifyAndParseBackup()` + `BackupDataSchema.parse()` + `restoreService.restoreFromBackup()`.
  - **Disaster-recovery note**: Because backup HMAC signatures are keyed with `JWT_SECRET`, restoring a Google Drive backup onto a **rebuilt** server requires preserving the same `JWT_SECRET` in `.env`. Both the setup guide and the Backup best practices panel call this out explicitly.
  - **Self-preservation on restore**: `backup.service.ts` never exports `googleOAuth*` or `googleDrive*` columns, and `restore.service.ts` leaves all existing `googleOAuth*` and `googleDrive*` columns untouched so restoring from Google Drive never disconnects the user's Google account.

### 3.5 Per-User Scheduling & 10-Backup Retention Policy

Travel Life's existing `backend/src/services/scheduledBackup.service.ts` is server-wide (operator env vars `BACKUP_SCHEDULE_ENABLED`, `BACKUP_CRON`, `BACKUP_DIR`). Google Drive backups are **per-user**:

- Register an always-on **hourly cron job** (`10 * * * *`, offset from existing `:00`, `:15`, `:30` jobs in `backend/src/config/cron.ts`) that queries only users with `googleDriveAutoBackupEnabled = true AND googleOAuthRefreshToken IS NOT NULL`, through an accessor in `_shared/userSettings.ts`.
- Each user's schedule is evaluated in **their own timezone** using `resolveTimezone(user.timezone)` (`backend/src/services/_shared/timezoneResolution.ts`) and `date-fns-tz`:
  - Work out the most recent scheduled moment at or before now: today or yesterday at the chosen hour (daily), or the last chosen weekday at that hour (weekly).
  - The backup is due when `googleDriveLastScheduledAt` is null or earlier than that moment. Missed times are caught up once, however long the server was down.
  - `googleDriveLastScheduledAt` is set when a scheduled backup succeeds, and when the user switches automatic backups on. A failed backup is retried every hour.
  - An unknown timezone name falls back to UTC instead of never being due.
- **Retention (keep last 10 automatic backups by default)**:
  - Default `googleDriveRetentionCount = 10` (user-configurable `1–100`).
  - Only files tagged `appProperties.backupKind === 'scheduled'` **and** with this user's `owner` tag are eligible for automatic pruning; **manual backups are never auto-deleted**.
  - Automatic retention pruning calls `DELETE /drive/v3/files/{fileId}` (permanent delete) so pruned backups free Drive storage quota immediately rather than sitting in Trash for 30 days. It reads every page of the list, never deletes the file just uploaded, and a failure to prune does not fail the backup.
  - User-triggered deletes from the UI call `PATCH /drive/v3/files/{fileId}` `{ trashed: true }` (move to Google Drive Trash) for a 30-day safety net.
- **Concurrency & isolation**:
  - In-memory `inFlightBackups = new Set<number>()` prevents overlapping manual and scheduled backups for the same user (manual calls while in flight return `409 Conflict`). A restore from Drive takes the same lock. A second cron tick does nothing while the first is still running.
  - Users run sequentially during the cron tick so one user's failure never blocks another and memory stays bounded.

---

## 4. Phase 1: User Setup in Google Cloud Console

Documented in the collapsible `<details>` guide inside `GoogleAccountSettings.tsx` and in `docs/guides/`:

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Enable the APIs you plan to use:
   - **Google Drive API** (for Google Drive backups)
   - **Google Photos Picker API** (for Google Photos imports)
3. Configure the **OAuth consent screen** and add the matching scope(s):
   - `https://www.googleapis.com/auth/drive.file` (Drive backups)
   - `https://www.googleapis.com/auth/photospicker.mediaitems.readonly` (Photos picker)
   - *Note*: **Testing** mode (with your Google account as a Test User) works for Photos and manual Drive backups, but expires refresh tokens after 7 days. For **automatic scheduled backups**, publish to **In production** (personal Gmail) or choose **Internal** (Google Workspace).
4. Create **one** **OAuth 2.0 Client ID** (Web application) and register the single Authorized Redirect URI shown in Travel Life Settings:
   - Development: `http://localhost:5000/api/google-auth/callback`
   - Production: `<BASE_URL>/api/google-auth/callback`
5. Paste the **Client ID** and **Client Secret** into **Settings → Integrations → Google account**, save, and connect **Google Photos**, **Google Drive backups**, or both.

---

## 5. Phase 2: Database Schema & Migration

### 5.1 `UserIntegrations` Schema (`backend/prisma/schema.prisma`)

Replaces the PR #311 `googlePhotos*` columns on `UserIntegrations` with shared `googleOAuth*` columns plus Google Drive backup configuration/status columns, accessed exclusively via `backend/src/services/_shared/userSettings.ts`:

```prisma
model UserIntegrations {
  // Existing non-Google fields (Immich, weather, aviationstack, ORS, LLM, SMTP, googleMapsApiKey)...

  // Shared Google OAuth 2.0 credentials & tokens (client secret and tokens encrypted via security/encryption.ts)
  googleOAuthClientId      String?   @map("google_oauth_client_id") @db.VarChar(500)
  googleOAuthClientSecret  String?   @map("google_oauth_client_secret") @db.Text
  googleOAuthAccessToken   String?   @map("google_oauth_access_token") @db.Text
  googleOAuthRefreshToken  String?   @map("google_oauth_refresh_token") @db.Text
  googleOAuthTokenExpiry   DateTime? @map("google_oauth_token_expiry")
  googleOAuthGrantedScopes String?   @map("google_oauth_granted_scopes") @db.Text // space-delimited scopes returned by Google
  googleOAuthAccountEmail  String?   @map("google_oauth_account_email") @db.VarChar(255)

  // Google Drive backup target, schedule, and operational status
  googleDriveFolderId          String?   @map("google_drive_folder_id") @db.VarChar(255)
  googleDriveFolderName        String    @default("Travel Life Backups") @map("google_drive_folder_name") @db.VarChar(255)
  googleDriveAutoBackupEnabled Boolean   @default(false) @map("google_drive_auto_backup_enabled")
  googleDriveBackupFrequency   String    @default("daily") @map("google_drive_backup_frequency") @db.VarChar(20) // 'daily' | 'weekly'
  googleDriveBackupHour        Int       @default(3) @map("google_drive_backup_hour") // 0-23 in user's timezone
  googleDriveBackupDayOfWeek   Int       @default(0) @map("google_drive_backup_day_of_week") // 0 (Sun) - 6 (Sat), used when weekly
  googleDriveRetentionCount    Int       @default(10) @map("google_drive_retention_count") // 1-100 automatic backups to keep
  googleDriveLastBackupAt      DateTime? @map("google_drive_last_backup_at")
  googleDriveLastBackupStatus  String?   @map("google_drive_last_backup_status") @db.VarChar(20) // 'success' | 'failed' | 'auth_expired'
  googleDriveLastBackupError   String?   @map("google_drive_last_backup_error") @db.Text
  googleDriveLastScheduledAt   DateTime? @map("google_drive_last_scheduled_at")
}
```

### 5.2 Migration SQL (`backend/prisma/migrations/20261213020000_add_google_drive_backups/migration.sql`)

Cleanly upgrades databases that already ran PR #311's `20261213010000_add_google_integrations` migration—preserving any existing Google Photos OAuth credentials and active connections without data loss:

```sql
-- Generalize per-user Google Photos OAuth columns into shared Google OAuth (serving both
-- Google Photos Picker and Google Drive backups via incremental authorization) and add
-- per-user Google Drive backup schedule/status columns.

-- 1. Add new shared OAuth columns & Google Drive backup config/status columns
ALTER TABLE "user_integrations"
  ADD COLUMN IF NOT EXISTS "google_oauth_client_id" VARCHAR(500),
  ADD COLUMN IF NOT EXISTS "google_oauth_client_secret" TEXT,
  ADD COLUMN IF NOT EXISTS "google_oauth_access_token" TEXT,
  ADD COLUMN IF NOT EXISTS "google_oauth_refresh_token" TEXT,
  ADD COLUMN IF NOT EXISTS "google_oauth_token_expiry" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "google_oauth_granted_scopes" TEXT,
  ADD COLUMN IF NOT EXISTS "google_oauth_account_email" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "google_drive_folder_id" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "google_drive_folder_name" VARCHAR(255) NOT NULL DEFAULT 'Travel Life Backups',
  ADD COLUMN IF NOT EXISTS "google_drive_auto_backup_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "google_drive_backup_frequency" VARCHAR(20) NOT NULL DEFAULT 'daily',
  ADD COLUMN IF NOT EXISTS "google_drive_backup_hour" INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS "google_drive_backup_day_of_week" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "google_drive_retention_count" INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS "google_drive_last_backup_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "google_drive_last_backup_status" VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "google_drive_last_backup_error" TEXT,
  ADD COLUMN IF NOT EXISTS "google_drive_last_scheduled_at" TIMESTAMP(3);

-- 2. Backfill from PR #311's google_photos_* columns if present, then drop the old columns
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'user_integrations' AND column_name = 'google_photos_client_id'
  ) THEN
    UPDATE "user_integrations"
    SET
      "google_oauth_client_id"      = COALESCE("google_oauth_client_id", "google_photos_client_id"),
      "google_oauth_client_secret"  = COALESCE("google_oauth_client_secret", "google_photos_client_secret"),
      "google_oauth_access_token"   = COALESCE("google_oauth_access_token", "google_photos_access_token"),
      "google_oauth_refresh_token"  = COALESCE("google_oauth_refresh_token", "google_photos_refresh_token"),
      "google_oauth_token_expiry"   = COALESCE("google_oauth_token_expiry", "google_photos_token_expiry"),
      "google_oauth_granted_scopes" = CASE
        WHEN "google_oauth_granted_scopes" IS NOT NULL THEN "google_oauth_granted_scopes"
        WHEN "google_photos_connected" = true AND "google_photos_refresh_token" IS NOT NULL
          THEN 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly'
        ELSE NULL
      END;

    ALTER TABLE "user_integrations"
      DROP COLUMN IF EXISTS "google_photos_client_id",
      DROP COLUMN IF EXISTS "google_photos_client_secret",
      DROP COLUMN IF EXISTS "google_photos_access_token",
      DROP COLUMN IF EXISTS "google_photos_refresh_token",
      DROP COLUMN IF EXISTS "google_photos_token_expiry",
      DROP COLUMN IF EXISTS "google_photos_connected";
  END IF;
END
$$;

-- 3. Vocabulary & range CHECK constraints
ALTER TABLE "user_integrations"
  DROP CONSTRAINT IF EXISTS "user_integrations_google_drive_backup_frequency_check",
  ADD CONSTRAINT "user_integrations_google_drive_backup_frequency_check"
    CHECK ("google_drive_backup_frequency" IN ('daily', 'weekly')) NOT VALID;
ALTER TABLE "user_integrations"
  VALIDATE CONSTRAINT "user_integrations_google_drive_backup_frequency_check";

ALTER TABLE "user_integrations"
  DROP CONSTRAINT IF EXISTS "user_integrations_google_drive_backup_hour_check",
  ADD CONSTRAINT "user_integrations_google_drive_backup_hour_check"
    CHECK ("google_drive_backup_hour" BETWEEN 0 AND 23) NOT VALID;
ALTER TABLE "user_integrations"
  VALIDATE CONSTRAINT "user_integrations_google_drive_backup_hour_check";

ALTER TABLE "user_integrations"
  DROP CONSTRAINT IF EXISTS "user_integrations_google_drive_backup_day_of_week_check",
  ADD CONSTRAINT "user_integrations_google_drive_backup_day_of_week_check"
    CHECK ("google_drive_backup_day_of_week" BETWEEN 0 AND 6) NOT VALID;
ALTER TABLE "user_integrations"
  VALIDATE CONSTRAINT "user_integrations_google_drive_backup_day_of_week_check";

ALTER TABLE "user_integrations"
  DROP CONSTRAINT IF EXISTS "user_integrations_google_drive_retention_count_check",
  ADD CONSTRAINT "user_integrations_google_drive_retention_count_check"
    CHECK ("google_drive_retention_count" BETWEEN 1 AND 100) NOT VALID;
ALTER TABLE "user_integrations"
  VALIDATE CONSTRAINT "user_integrations_google_drive_retention_count_check";

ALTER TABLE "user_integrations"
  DROP CONSTRAINT IF EXISTS "user_integrations_google_drive_last_backup_status_check",
  ADD CONSTRAINT "user_integrations_google_drive_last_backup_status_check"
    CHECK (
      "google_drive_last_backup_status" IS NULL
      OR "google_drive_last_backup_status" IN ('success', 'failed', 'auth_expired')
    ) NOT VALID;
ALTER TABLE "user_integrations"
  VALIDATE CONSTRAINT "user_integrations_google_drive_last_backup_status_check";
```

> **Note**: `backup.service.ts` and `restore.service.ts` require **no backup format version bump**: no `googleOAuth*` or `googleDrive*` columns are serialized into backups, and restoring a backup leaves existing `googleOAuth*` and `googleDrive*` columns untouched.

---

## 6. Phase 3: Backend Architecture

### 6.1 Shared Google Auth Service (`backend/src/services/googleAuth.service.ts`)

Replaces `backend/src/services/googlePhotosAuth.service.ts` and serves both `googlePhotos.service.ts` and `googleDrive.service.ts`:

- **Scope registry**:

```ts
export const GOOGLE_SCOPES = {
  photos: 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly',
  drive: 'https://www.googleapis.com/auth/drive.file',
} as const;
export type GoogleOAuthFeature = keyof typeof GOOGLE_SCOPES;
```

- **`getSettings(userId)`**: Returns `{ clientId, clientSecretSet, configured, redirectUri, accountEmail, features: { photos: { connected }, drive: { connected, authExpired } } }` (never returns secrets or tokens).
- **`updateSettings(userId, { clientId, clientSecret })`**: Encrypts `clientSecret` with `encryptSecret()`. If credentials change or are cleared, clears all `googleOAuth*` tokens/scopes/email and disables `googleDriveAutoBackupEnabled`. Sending the stored Client ID again is not a change.
- **`getAuthorizationUrl(userId, { features, returnTo })`**:
  - Validates `features` is non-empty (`['photos']`, `['drive']`, or `['photos', 'drive']`).
  - Generates 32-byte `state` + PKCE `S256` `codeVerifier`, stored in bounded TTL map (`10 min`, max `1000` entries) alongside `{ userId, codeVerifier, requestedFeatures, returnTo, expiresAt }`.
  - Passes `scope` (space-delimited requested scopes), `include_granted_scopes: 'true'`, `access_type: 'offline'`, `prompt: 'consent'`, `redirect_uri: getGoogleOAuthRedirectUri()` (`<BASE_URL>/api/google-auth/callback`).
- **`handleCallback(code, state, cookieState)`**:
  - Timing-safe verification against `google_oauth_state` `httpOnly` `SameSite=Lax` cookie (`path: '/api/google-auth'`), consumes single-use state.
  - Exchanges `code` + `code_verifier` at `https://oauth2.googleapis.com/token`.
  - Parses authoritative granted scopes from `tokenData.scope` (falling back to requested scopes only if omitted). If none of the requested scopes were granted, saves nothing and redirects with `reason=scope_not_granted`; if only some were, saves and redirects with `reason=scope_partial`.
  - Requires a refresh token in the response; never falls back to the stored one, which may belong to another Google account.
  - If `GOOGLE_SCOPES.drive` is present in `grantedScopes`, performs a best-effort `GET https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)` to store `googleOAuthAccountEmail` (clears stale `googleDriveLastBackupStatus = 'auth_expired'` on reconnect).
  - Encrypts and stores access/refresh tokens, expiry, and `googleOAuthGrantedScopes`; returns `{ userId, returnTo }`.
- **`getValidAccessToken(userId, feature: GoogleOAuthFeature)`**:
  - Checks `googleOAuthRefreshToken` and `hasScope(integrations.googleOAuthGrantedScopes, GOOGLE_SCOPES[feature])`.
  - Returns cached access token if `> 5 min` before expiry, else calls deduplicated `refreshAccessToken(userId)` (one `inFlightRefreshes` entry per `userId`).
  - On `invalid_grant` only, and only if the stored refresh token is still the one that failed: clears the `googleOAuth*` tokens and email (the scopes stay, for reconnecting). If Drive had been granted, sets `googleDriveLastBackupStatus = 'auth_expired'`, and with automatic backups on sends one push alert. Any other refresh failure leaves the connection alone.
  - Not connected, missing scope and expired access are `AppError(..., 409)`, never 401 (the web client would try to renew the Travel Life session).
- **`disconnect(userId)`**: Best-effort revoke at `https://oauth2.googleapis.com/revoke`, clears tokens/scopes/email, sets `googleDriveAutoBackupEnabled = false`, clears an `auth_expired` status (keeps Client ID & Secret).

### 6.2 Shared Backup Verification (`backend/src/services/backupIntegrity.service.ts`)

Extract the HMAC-SHA256 verification block from `backend/src/controllers/backup.controller.ts` into a shared helper:

```ts
export function verifyAndParseBackup(rawBackupData: unknown, userId: number): BackupData
```

- Verifies `integrity.algorithm === 'hmac-sha256'` and timing-safe HMAC match against `computeBackupHmac(dataWithoutIntegrity)`.
- Respects `ALLOW_UNSIGNED_BACKUP_RESTORE=true` only when `integrity` is absent (unchanged behavior).
- Runs `BackupDataSchema.parse(rawBackupData)` and returns typed `BackupData`.
- Used identically by `backupController.restoreFromBackup` and `googleDriveService.restoreBackupFromDrive`.

### 6.3 Sequence Flows

#### Shared OAuth + Incremental Authorization Sequence

```mermaid
sequenceDiagram
    actor User
    participant UI as Settings UI (Integrations or Backup)
    participant API as Express /api/google-auth
    participant DB as PostgreSQL (user_integrations)
    participant Google as Google OAuth + Drive API

    User->>UI: Click "Connect Google Drive" (or "Connect Google Photos")
    UI->>API: POST /api/google-auth/url { features: ["drive"], returnTo: "backup" }
    API->>DB: Load googleOAuthClientId + decrypt(Secret)
    API-->>UI: 200 { url } + Set-Cookie: google_oauth_state (HttpOnly, SameSite=Lax)
    UI->>Google: Browser redirect (scope=drive.file, include_granted_scopes=true, PKCE S256)
    User->>Google: Approves consent
    Google->>API: GET /api/google-auth/callback?code=...&state=...
    API->>API: Verify state cookie (timingSafeEqual) & consume PKCE verifier
    API->>Google: POST oauth2.googleapis.com/token (code + code_verifier)
    Google-->>API: access_token + refresh_token + expires_in + authoritative scope list
    opt drive.file in granted scopes
        API->>Google: GET drive/v3/about?fields=user(emailAddress)
        Google-->>API: { user: { emailAddress } }
    end
    API->>DB: Encrypt & save tokens, googleOAuthGrantedScopes, accountEmail
    API-->>UI: 302 /settings?tab=<returnTo>&google_auth=connected
```

#### Manual / Scheduled Backup Upload & Retention Sequence

```mermaid
sequenceDiagram
    participant Caller as User / Hourly Cron
    participant GDSvc as googleDrive.service.ts
    participant GAS as googleAuth.service.ts
    participant BKP as backup.service.ts
    participant Drive as Google Drive API v3
    participant DB as PostgreSQL

    Caller->>GDSvc: runBackup(userId, kind: 'manual' | 'scheduled')
    GDSvc->>GDSvc: Acquire inFlightBackups lock (409 if busy)
    GDSvc->>GAS: getValidAccessToken(userId, 'drive')
    GDSvc->>BKP: createBackup(userId) → signBackup(data)
    GDSvc->>Drive: Ensure folder (GET folderId or search appProperties, else POST folder)
    GDSvc->>Drive: POST /upload/drive/v3/files?uploadType=resumable
    GDSvc->>Drive: PUT <validated googleapis.com session URI> (JSON bytes)
    Drive-->>GDSvc: 200 { id, name, size, createdTime, webViewLink }
    opt kind === 'scheduled'
        GDSvc->>Drive: GET /drive/v3/files (backupKind='scheduled' and owner=this user)
        GDSvc->>Drive: DELETE oldest files beyond googleDriveRetentionCount (default 10)
    end
    GDSvc->>DB: Update googleDriveLastBackupAt, status='success', error=null
    GDSvc->>GDSvc: Release lock
```

### 6.4 Google Drive Service Details (`backend/src/services/googleDrive.service.ts`)

| Operation | Google Drive API v3 Call | Notes |
| --------- | ------------------------ | ----- |
| **Ensure folder** | `GET /drive/v3/files/{folderId}?fields=id,name,trashed,webViewLink` → fallback search `q="mimeType='application/vnd.google-apps.folder' and trashed=false and appProperties has { key='travelLifeBackupFolder' and value='true' }"` → fallback `POST /drive/v3/files` | Auto-recovers if the user deleted/trashed the folder in Drive. Renaming `googleDriveFolderName` in Settings renames the existing folder via `PATCH` (or creates a new one if missing) |
| **Upload backup** | `POST /upload/drive/v3/files?uploadType=resumable`, then `PUT` to the session URI | Sets `parents: [folderId]`, `mimeType: 'application/json'`, and `appProperties: { app: 'travel-life', backupVersion, backupKind, exportedAt, tripCount, owner }` |
| **List backups** | `GET /drive/v3/files?q="trashed=false and appProperties has { key='app' and value='travel-life' }"&orderBy=createdTime desc&pageSize=50&fields=nextPageToken,files(id,name,size,createdTime,webViewLink,appProperties)` | Google Drive is the source of truth—files deleted in Drive UI disappear automatically. Not limited to the folder id, so a rebuilt server finds its old backups |
| **Download / Restore** | `GET /drive/v3/files/{fileId}?fields=id,name,size,trashed,appProperties` then `GET /drive/v3/files/{fileId}?alt=media` | Validates `fileId` (`^[A-Za-z0-9_-]{10,128}$`), checks `appProperties.app === 'travel-life'`, streams through a `100 MB` byte-cap `Transform`, parses JSON, then calls `verifyAndParseBackup()` |
| **User delete** | `PATCH /drive/v3/files/{fileId}` `{ trashed: true }` | Moves to Google Drive Trash (30-day recovery window) |
| **Retention prune** | `DELETE /drive/v3/files/{fileId}` | Permanent delete of excess `backupKind='scheduled'` files with this user's `owner` tag beyond `googleDriveRetentionCount` (default `10`); frees Drive quota immediately |

**Retry & Error Mapping**:

- On HTTP `401` from Drive API: force one token refresh (`googleAuthService.refreshAccessToken(userId)`) and retry the call once.
- On `403` with `reason === 'storageQuotaExceeded'`: throw `AppError('Your Google Drive storage is full. Free up space and try again.', 507)`.
- On `404` for a backup file: throw `AppError("We couldn't find that backup in Google Drive. It may have been deleted.", 404)`.
- On `429`, or `403` with `userRateLimitExceeded`, `rateLimitExceeded` or `dailyLimitExceeded`: throw `AppError('Google Drive is busy. Wait a few minutes and try again.', 503)`. Not 429: the web client repeats those on its own.
- On `403` with `accessNotConfigured` or `SERVICE_DISABLED`: throw `AppError('The Google Drive API is off in your Google Cloud project. Turn it on, wait a few minutes and try again.', 400)`.
- Anything else, including timeouts: `AppError("Couldn't reach Google Drive. Try again in a moment.", 502)`.
- Only the HTTP status and Google's `reason` are logged. `googleDriveLastBackupError` only ever holds an `AppError` message or a generic one.

### 6.5 API Routes

Mounted in `backend/src/index.ts`:

#### Shared Google OAuth (`/api/google-auth`)

| Method | Path | Middleware | Purpose |
| ------ | ---- | ---------- | ------- |
| `GET` | `/api/google-auth/callback` | *(public — state cookie + PKCE)* | Unified OAuth callback; exchanges code, stores authoritative granted scopes, redirects to Settings |
| `GET` | `/api/google-auth/settings` | `authenticate` | Returns OAuth credential status, redirect URI, connected email, and per-feature connection flags (`photos`, `drive`) |
| `PUT` | `/api/google-auth/settings` | `authenticate` | Save or clear shared OAuth Client ID & Client Secret |
| `POST` | `/api/google-auth/url` | `authenticate` | Generates PKCE + incremental-scope OAuth URL (`{ features: ('photos' \| 'drive')[], returnTo?: 'integrations' \| 'backup' }`) and sets `google_oauth_state` cookie |
| `POST` | `/api/google-auth/disconnect` | `authenticate` | Revokes shared Google token, clears tokens/scopes, disables Drive auto-backup (keeps Client ID & Secret) |

#### Google Drive Backups (`/api/google-drive`)

| Method | Path | Middleware | Purpose |
| ------ | ---- | ---------- | ------- |
| `GET` | `/api/google-drive/settings` | `authenticate` | Returns Drive connection status, folder metadata (`id`, `name`, `webViewLink`), schedule config, retention count, and last backup status/error |
| `PUT` | `/api/google-drive/settings` | `authenticate` | Update backup folder name, auto-backup toggle, frequency, hour, day of week, and retention count (`1–100`) |
| `GET` | `/api/google-drive/backups` | `authenticate` | Lists Travel Life backups in the user's Drive folder (`?pageToken=...`) |
| `POST` | `/api/google-drive/backups` | `authenticate`, `backupLimiter` | Creates a signed backup and uploads it to Google Drive (`backupKind: 'manual'`) |
| `GET` | `/api/google-drive/backups/:fileId/download` | `authenticate`, `externalApiLimiter` | Streams the backup `.json` file from Google Drive to the browser as a download |
| `POST` | `/api/google-drive/backups/:fileId/restore` | `authenticate`, `backupLimiter` | Downloads from Drive, verifies HMAC + Zod schema, and runs `restoreService.restoreFromBackup(userId, data, options)` |
| `DELETE` | `/api/google-drive/backups/:fileId` | `authenticate` | Moves the backup file to Google Drive Trash |

**Response shapes** (the `data` of the usual envelope):

```ts
// GET/PUT /api/google-auth/settings and POST /api/google-auth/disconnect
interface GoogleAuthSettings {
  clientId: string | null;
  clientSecretSet: boolean;
  configured: boolean;
  redirectUri: string;
  accountEmail: string | null;
  features: {
    photos: { connected: boolean };
    drive: { connected: boolean; authExpired: boolean };
  };
}
// POST /api/google-auth/url -> { url: string }

// GET/PUT /api/google-drive/settings
interface GoogleDriveSettings {
  configured: boolean;
  connected: boolean;
  authExpired: boolean;
  accountEmail: string | null;
  folder: { id: string | null; name: string; webViewLink: string | null }; // link built from the id, no Drive call
  autoBackupEnabled: boolean;
  frequency: 'daily' | 'weekly';
  hour: number; // 0-23 in `timezone`
  dayOfWeek: number; // 0 (Sun) - 6 (Sat)
  retentionCount: number; // 1-100
  timezone: string; // the zone the schedule runs in
  lastBackupAt: string | null; // last success
  lastBackupStatus: 'success' | 'failed' | 'auth_expired' | null;
  lastBackupError: string | null;
}
// PUT body: any of { folderName, autoBackupEnabled, frequency, hour, dayOfWeek, retentionCount }

interface GoogleDriveBackup {
  id: string;
  name: string;
  size: number | null;
  createdTime: string;
  webViewLink: string | null;
  kind: 'manual' | 'scheduled';
  backupVersion: string | null;
  tripCount: number | null;
}
// GET    /backups                  -> { backups: GoogleDriveBackup[]; nextPageToken: string | null }
// POST   /backups                  -> 201 GoogleDriveBackup
// GET    /backups/:fileId/download -> the raw .json file as an attachment (no envelope)
// POST   /backups/:fileId/restore  body { options?: RestoreOptions } -> { message, stats } (as /api/backup/restore)
// DELETE /backups/:fileId          -> { trashed: true }
```

#### Google Photos (`/api/google-photos` — simplified from PR #311)

- Retains `/picker/preview` (`authenticateMedia`), `/picker/session*`, and `/import` (`importBatchLimiter`).
- Removes the duplicate `/settings`, `/auth/url`, `/auth/callback`, and `/auth/disconnect` routes (now handled by `/api/google-auth/*`).

### 6.6 Per-User Cron Scheduler (`backend/src/services/googleDriveScheduledBackup.service.ts`)

Registered in `backend/src/config/cron.ts`:

```ts
// Hourly check for users with automatic Google Drive backups enabled.
// No-op (a single query) when no users have opted in.
cron.schedule('10 * * * *', async () => {
  try {
    const result = await googleDriveScheduledBackupService.runDueBackups();
    if (result.attempted > 0) {
      logger.info(
        `Google Drive scheduled backups: ${result.succeeded} ok, ${result.failed} failed.`
      );
    }
  } catch (error) {
    logger.error('Error during Google Drive scheduled backup cron job:', error);
  }
});
```

**Due-check helper (`isBackupDue`, pure function)**:

- `latestScheduledAt(now, { frequency, hour, dayOfWeek, timezone })` returns the most recent scheduled moment at or before `now`, using `date-fns-tz` so daylight saving changes are handled.
- `isBackupDue` is `lastScheduledAt === null || lastScheduledAt < latestScheduledAt(...)`.
- **Alert deduplication**: When a scheduled backup moves `googleDriveLastBackupStatus` from `'success'` (or `null`) to `'failed'`, sends one push notification via `pushNotificationService.sendToUser()` without repeating it on later ticks. The `'auth_expired'` alert comes from `googleAuth.service.ts`.

### 6.7 Backend File Inventory

| File | Action | Purpose |
| ---- | ------ | ------- |
| `backend/prisma/schema.prisma` | Modify | Replace `googlePhotos*` OAuth columns with shared `googleOAuth*` columns; add `googleDrive*` backup config/status columns on `UserIntegrations` |
| `backend/prisma/migrations/20261213020000_add_google_drive_backups/migration.sql` | Create | Backfill & drop old `google_photos_*` columns, add shared `google_oauth_*` + `google_drive_*` columns and `CHECK` constraints |
| `backend/src/types/googleAuth.types.ts` | Create | Zod schemas & types for shared Google OAuth settings and feature authorization |
| `backend/src/services/googleAuth.service.ts` | Create | Shared PKCE `S256`, incremental scopes, state cookie validation, deduplicated refresh, revocation (replaces `googlePhotosAuth.service.ts`) |
| `backend/src/controllers/googleAuth.controller.ts` | Create | Thin HTTP controllers for `/api/google-auth/*` and `google_oauth_state` cookie |
| `backend/src/routes/googleAuth.routes.ts` | Create | Express router for `/api/google-auth/*` |
| `backend/src/services/googlePhotosAuth.service.ts` | Remove | Superseded by `googleAuth.service.ts` |
| `backend/src/services/googlePhotos.service.ts` | Modify | Call `googleAuthService.getValidAccessToken(userId, 'photos')` |
| `backend/src/controllers/googlePhotos.controller.ts` & `routes/googlePhotos.routes.ts` | Modify | Remove auth/settings handlers moved to `googleAuth`; keep Picker & import routes |
| `backend/src/services/backupIntegrity.service.ts` | Modify | Extract `verifyAndParseBackup()` shared by local and Drive restore |
| `backend/src/controllers/backup.controller.ts` | Refactor | Call `verifyAndParseBackup()` |
| `backend/src/types/googleDrive.types.ts` | Create | Zod schemas (`.optional()` on updates; these columns cannot be null) & Drive backup interfaces |
| `backend/src/services/googleDrive.service.ts` | Create | Drive v3 folder management, resumable upload, list, download, restore, trash, retention prune (default 10) |
| `backend/src/services/googleDriveScheduledBackup.service.ts` | Create | Pure `isBackupDue()` + hourly runner + transition-only push alert |
| `backend/src/controllers/googleDrive.controller.ts` | Create | Thin HTTP controllers for `/api/google-drive/*` |
| `backend/src/routes/googleDrive.routes.ts` | Create | Express router with `authenticate` + `backupLimiter` |
| `backend/src/index.ts` | Modify | Mount `/api/google-auth` and `/api/google-drive` routes |
| `backend/src/config/cron.ts` | Modify | Register hourly `10 * * * *` Google Drive backup check |

---

## 7. Phase 4: Frontend UX & Components

All UI copy follows [Voice and Tone](../guides/VOICE_AND_TONE.md) (plain words, sentence case, calm errors) and [Style Guide](../architecture/STYLE_GUIDE.md). All timestamps use `useTimezoneResolver()`.

### 7.1 Settings → Integrations (`GoogleAccountSettings.tsx`)

Replaces `GooglePhotosSettings.tsx` inside `frontend/src/components/settings/IntegrationsSection.tsx` (`GoogleMapsSettings` stays separate for API-key config):

- **Header**: `Google account` — *"Connect your Google account for Google Photos imports and Google Drive backups."*
- **Status pill**:
  - `Connected` (`tone="on"`) — when at least one feature is connected (and Drive is not `auth_expired`)
  - `Reconnect needed` (`tone="warning"`) — when Drive `auth_expired` is set
  - `Configured` (`tone="warning"`) — credentials saved, no features connected yet
  - `Not set up` (`tone="off"`)
- **Credentials section**:
  - Read-only **Authorized redirect URI** (`<BASE_URL>/api/google-auth/callback`) + Copy button
  - **OAuth Client ID** & masked **OAuth Client Secret** (Show/Hide toggle, never sent back)
  - **Save credentials** & **Remove credentials** buttons
- **Connected features section** (enabled once credentials are saved; displays `accountEmail` when available):
  - **Google Photos**: Badge (`Connected` / `Not connected`) + **Connect Photos** button (`features: ['photos']`)
  - **Google Drive backups**: Badge (`Connected` / `Reconnect needed` / `Not connected`) + **Connect Drive** / **Reconnect** button (`features: ['drive']`) + link **"Manage backups and schedule"** → `/settings?tab=backup` when connected
  - Convenience action when neither is connected: **Connect Photos and Drive** (`features: ['photos', 'drive']`)
  - **Disconnect Google account** button (when any feature is connected; `useConfirmDialog` lists every active feature that will be revoked)
- **Collapsible `<details>` setup guide**: Single walkthrough for Google Cloud Console covering both APIs, the single redirect URI, and the **Testing vs. Production** 7-day token expiry note.
- **Callback toast handling**: Reads `?google_auth=connected|error&reason=...`, shows appropriate toast (including `scope_not_granted` and `scope_partial`), refreshes status, and strips query params.

### 7.2 Settings → Backup and restore (`GoogleDriveBackupPanel.tsx`)

Rendered inside `frontend/src/components/settings/BackupRestoreSection.tsx` as a dedicated `SettingsPanel` (`title="Google Drive backups"`):

1. **Not configured state** (no Google OAuth Client ID/Secret saved yet):
   - *"Save backups to your Google Drive automatically or on demand, and restore from them anytime."*
   - Button: **Set up Google account** → `/settings?tab=integrations&google_auth=setup` (auto-expands `GoogleAccountSettings`).
2. **Configured, Drive not yet connected** (e.g., user already set up Google Photos):
   - Direct **Connect Google Drive** button right inside the Backup tab (`POST /api/google-auth/url` with `{ features: ['drive'], returnTo: 'backup' }`)—no trip back to the Integrations tab required.
3. **Reconnect-needed state** (`lastBackupStatus === 'auth_expired'`):
   - `<Notice tone="warning">` *"Google Drive access expired. Reconnect your account to resume backups."* with a direct **Reconnect Google Drive** button (`returnTo: 'backup'`).
4. **Connected state**:
   - **Summary row**: Connected account email · Folder name (linked to `webViewLink` with `rel="noopener noreferrer"`) · Last backup timestamp (formatted in user's timezone) & status.
   - **Primary action**: **Back up to Google Drive** button (`Backing up to Google Drive…` spinner; refreshes list on completion; toast `"Backup saved to Google Drive"`).
   - **Automatic backups form** (uses `useSubmitLock`):
     - Checkbox: `Back up automatically`
     - Frequency select: `Daily` / `Weekly` (+ Day of week select when `Weekly`)
     - Time select: Hour of day (`00:00`–`23:00`) with helper text showing the user's resolved timezone
     - Retention select: `Keep last` `[5 | 10 (default) | 20 | 30 | 50]` `automatic backups`, plus the saved number if it is another one (helper: *"Manual backups are never deleted automatically."*)
     - Folder name input (default `Travel Life Backups`)
     - **Save schedule** button
   - **Backups in Google Drive list**:
     - Loading: `"Loading Google Drive backups…"`
     - Empty: `"No backups in Google Drive yet"` / *"Run your first backup above to save a copy to your Drive."*
     - Each row displays formatted date/time, badge (`Manual` / `Automatic`), file size, backup format version, and actions:
       - **Restore**: Confirmation dialog with `Clear existing data (recommended)` and `Import photo metadata` checkboxes + danger warning → `POST /api/google-drive/backups/:fileId/restore` → page reload.
       - **Download**: Streams `.json` locally.
       - **Delete**: `useConfirmDialog` (*"Move backup to Google Drive Trash?"* / *"The file moves to your Google Drive Trash, where you can recover it for 30 days."* / **Move to Trash**).
5. **Timeouts**: backup, restore and download requests set their own 10-minute timeout; the shared client stops after two.
6. **Privacy note**: backups are not encrypted, so the panel says that anyone who can open the Drive account can read them, including medical notes and journal entries.
7. **Best practices note**: Add a bullet in `BackupRestoreSection.tsx` noting that keeping a copy of the server's `JWT_SECRET` lets Drive backups verify cleanly after a full server rebuild.

### 7.3 Frontend File Inventory

| File | Action | Purpose |
| ---- | ------ | ------- |
| `frontend/src/types/googleAuth.ts` | Create | Shared Google OAuth settings & feature status types |
| `frontend/src/services/googleAuth.service.ts` | Create | Unwrapped `lib/axios.ts` client for `/api/google-auth/*` |
| `frontend/src/types/googleDrive.ts` | Create | TypeScript interfaces for Drive schedule & backup file metadata |
| `frontend/src/services/googleDrive.service.ts` | Create | Unwrapped `lib/axios.ts` client for `/api/google-drive/*` |
| `frontend/src/components/GoogleAccountSettings.tsx` | Create | Unified Settings → Integrations panel (replaces `GooglePhotosSettings.tsx`) |
| `frontend/src/components/GooglePhotosSettings.tsx` | Remove | Replaced by `GoogleAccountSettings.tsx` |
| `frontend/src/services/googlePhotos.service.ts` & `PhotoUpload.tsx` | Modify | Read Photos connection state from `googleAuthService.getSettings().features.photos.connected` |
| `frontend/src/components/GoogleDriveBackupPanel.tsx` | Create | Backup/schedule/list/restore panel for Settings → Backup and restore |
| `frontend/src/components/settings/IntegrationsSection.tsx` | Modify | Swap `GooglePhotosSettings` for `GoogleAccountSettings` |
| `frontend/src/components/settings/BackupRestoreSection.tsx` | Modify | Render `GoogleDriveBackupPanel` + `JWT_SECRET` recovery note |

---

## 8. Security & Threat Model

| Threat | Mitigation |
| ------ | ---------- |
| **OAuth token / Client Secret exposure at rest** | Encrypted in `user_integrations` with AES-256-GCM via `encryptSecret()` (`backend/src/security/encryption.ts`); never returned by API endpoints; never serialized by `backup.service.ts`. |
| **OAuth CSRF / login-CSRF on callback** | PKCE (`S256`) + 32-byte random single-use `state` bound to `httpOnly`, `SameSite=Lax` cookie (`path: '/api/google-auth'`) verified with `crypto.timingSafeEqual`. |
| **Partial-consent or account-switch scope mismatch** | Persist Google's authoritative `tokenData.scope` response (never blindly unioning old scopes) and reject callbacks missing the requested scope. |
| **API CSRF on backup/restore/delete** | All mutating routes sit behind `validateCsrf` (`backend/src/security/csrf.ts`) and `authenticate`. |
| **Bearer token exfiltration / SSRF** | Hardcoded `https://www.googleapis.com/` endpoints only; resumable upload `Location` URI validated against `https://www.googleapis.com/` with no redirects followed using the `Authorization` header. |
| **Drive `fileId` injection** | Strict regex `^[A-Za-z0-9_-]{10,128}$` before interpolation into URLs. |
| **Tampered backup restored from Google Drive** | Mandatory HMAC-SHA256 verification via `verifyAndParseBackup()`, `BackupDataSchema.parse()`, and `sanitizeStoredPath()` inside `restore.service.ts`. |
| **Memory exhaustion on Drive download** | Streaming download with hard `100 MB` byte-counter `Transform` aborts oversized payloads before JSON parsing. |
| **Abuse / quota burning** | Per-user `backupLimiter` (5 req/hr) applied to Drive upload and restore, `externalApiLimiter` to download; `inFlightBackups` lock prevents concurrent backup runs per user. |
| **Retention deletes someone else's backups** | Pruning needs both `backupKind='scheduled'` and this user's `owner` HMAC tag. |
| **Bearer token in logs or error text** | Axios errors are reduced to status and reason before logging; stored errors are user-facing messages only. |
| **Over-privileged Drive access** | Uses `drive.file` scope exclusively—Travel Life cannot read, list, or modify non-Travel-Life files in the user's Google Drive. |

---

## 9. Future Extensions (v2)

1. **Optional Passphrase Encryption (`.tlbackup.enc`)**:
   - Envelope format: `{ format: 'travel-life-encrypted-v1', kdf: 'scrypt', salt, iv, authTag, ciphertext }` (AES-256-GCM over the signed JSON payload), tagged `appProperties.encrypted = 'true'`.
   - Protects sensitive medical notes, loyalty numbers, and travel journals from cloud-side inspection while surviving server rebuilds without needing the old `JWT_SECRET`.
2. **Incremental Media Backup (`uploads/` subfolder in Drive)**:
   - Sync local photo originals, covers, avatars, and receipts into a `media/` subfolder keyed by SHA-256 hash (`appProperties.sha256`), skipping already-uploaded files, with optional download-on-restore.

---

## 10. Testing & Verification Plan

### Backend (Jest)

- `googleAuth.service.test.ts`: PKCE `S256`, incremental authorization (`include_granted_scopes=true`), authoritative `tokenData.scope` persistence, missing-scope rejection (`scope_not_granted`), partial consent, state TTL/cookie mismatch, single-use state, concurrent refresh deduplication across Photos + Drive, `invalid_grant` clearing + Drive `auth_expired` marking with one push, no clearing on other failures or when the user has reconnected meanwhile, revocation on disconnect.
- `googlePhotos.service.test.ts`: Verify Picker & import tests pass against `googleAuthService.getValidAccessToken(userId, 'photos')`.
- `googleDrive.service.test.ts`: Folder lookup/cache/auto-recreate on 404/trashed, resumable upload with URI host guard, `fileId` regex validation, 100 MB stream cap, HMAC verification on restore, retention pruning keeps newest `10` (or configured `N`) `scheduled` backups and preserves `manual` backups and other owners' files, errors never contain the bearer token, user delete moves to Trash, `401` single-retry refresh, `storageQuotaExceeded` mapping.
- `googleDriveScheduledBackup.service.test.ts`: Pure `isBackupDue()` tests across timezones (DST boundaries, daily, weekly, catch-up after downtime, late hours, retry after failure, unknown zone), concurrency lock, one-user failure isolation, transition-only push alerts.
- `backupIntegrity.service.test.ts` & `restore.service.test.ts`: Verify `verifyAndParseBackup()` and confirm restore preserves existing `googleOAuth*` and `googleDrive*` columns.
- **Throwaway PostgreSQL smoke test**: Verify migration applies cleanly on both an empty DB and a DB migrated to PR #311 (`20261213010000_add_google_integrations`) with populated `google_photos_*` rows, zero Prisma schema drift, and all five `CHECK` constraints verified.

### Frontend (Vitest)

- `GoogleAccountSettings.test.tsx`: Save/remove credentials, copy redirect URI, connect Photos / Drive / both, disconnect confirmation naming active features, OAuth callback query-param toasts (including `scope_not_granted`).
- `GoogleDriveBackupPanel.test.tsx`: Not-configured CTA, configured-but-Drive-unconnected direct Connect button, `auth_expired` reconnect banner, manual backup trigger + list refresh, schedule form save (default retention `10`) with timezone label, restore confirmation dialog with `RestoreOptions`, Trash delete confirmation.

### Manual Live Verification Checklist

- [ ] End-to-end OAuth consent: connect Photos first, then incrementally connect Drive (verify both stay connected, which relies on Google returning the combined scope list, and the single redirect URI works)
- [ ] Manual backup creates `Travel Life Backups/` folder in Drive and uploads valid `.json`
- [ ] Deleting the folder in Drive UI and clicking **Back up to Google Drive** recreates it cleanly
- [ ] Downloading the `.json` directly from `drive.google.com` restores cleanly in the local file uploader
- [ ] In-app restore from Drive replaces/merges data without disconnecting Google account
- [ ] Scheduled backup triggers at configured user-local hour and prunes excess automatic backups past `10` while keeping manual backups

---

## 11. Implementation Order

1. **Schema & migration**: Replace `googlePhotos*` OAuth columns with `googleOAuth*` + add `googleDrive*` columns on `UserIntegrations`; create backfill migration + `CHECK` constraints; verify against throwaway PostgreSQL.
2. **Shared Google OAuth & Photos refactor**: Build `googleAuth.types.ts`, `googleAuth.service.ts`, `googleAuth.controller.ts`, `googleAuth.routes.ts`; migrate `googlePhotos.service.ts` / `googlePhotos.controller.ts` / `googlePhotos.routes.ts` and verify all PR #311 Photos tests pass.
3. **Shared backup verification**: Extract `verifyAndParseBackup()` into `backupIntegrity.service.ts` and refactor `backup.controller.ts`.
4. **Google Drive API & scheduler**: Implement `googleDrive.types.ts`, `googleDrive.service.ts`, `googleDriveScheduledBackup.service.ts`, `googleDrive.controller.ts`, `googleDrive.routes.ts`; mount in `index.ts` and register hourly tick in `config/cron.ts`.
5. **Frontend UI**: Build `googleAuth.ts`/`googleAuth.service.ts`, `googleDrive.ts`/`googleDrive.service.ts`, replace `GooglePhotosSettings.tsx` with `GoogleAccountSettings.tsx`, update `PhotoUpload.tsx`, and add `GoogleDriveBackupPanel.tsx` inside `BackupRestoreSection.tsx`.
6. **Tests & docs**: Add Jest + Vitest suites, update `docs/architecture/DATABASE_SCHEMA.md`, `docs/architecture/FEATURE_MAP.md`, `docs/api/README.md`, `docs/plans/GOOGLE_PHOTOS_INTEGRATION_PLAN.md` (redirect URI / shared auth note), and `CHANGELOG.md`.
