-- Generalize the per-user Google Photos OAuth columns into shared Google OAuth (one grant serving
-- both the Google Photos Picker and Google Drive backups) and add the per-user Google Drive
-- backup schedule and status columns.

-- 1. New shared OAuth columns and Google Drive backup configuration/status columns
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

-- 2. Carry over the google_photos_* values (a database that never ran the Photos migration has none), then drop them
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

-- 3. Vocabulary and range CHECK constraints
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
