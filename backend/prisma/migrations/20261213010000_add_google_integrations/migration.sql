-- Optional Google Photos (Picker API, per-user OAuth) and Google Maps (per-user API key,
-- Places/Geocoding, Routes v2, 2D Map Tiles, Takeout/URL import) integrations.

-- 1. UserIntegrations: per-user encrypted Google Photos OAuth credentials/tokens and Google Maps API key
ALTER TABLE "user_integrations"
  ADD COLUMN IF NOT EXISTS "google_photos_client_id" VARCHAR(500),
  ADD COLUMN IF NOT EXISTS "google_photos_client_secret" TEXT,
  ADD COLUMN IF NOT EXISTS "google_photos_access_token" TEXT,
  ADD COLUMN IF NOT EXISTS "google_photos_refresh_token" TEXT,
  ADD COLUMN IF NOT EXISTS "google_photos_token_expiry" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "google_photos_connected" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "google_maps_api_key" TEXT;

-- 2. UserPreferences: independent Google Maps provider toggles
ALTER TABLE "user_preferences"
  ADD COLUMN IF NOT EXISTS "map_provider" VARCHAR(30) NOT NULL DEFAULT 'openstreetmap',
  ADD COLUMN IF NOT EXISTS "google_map_type" VARCHAR(20) NOT NULL DEFAULT 'roadmap',
  ADD COLUMN IF NOT EXISTS "geocoding_provider" VARCHAR(30) NOT NULL DEFAULT 'nominatim',
  ADD COLUMN IF NOT EXISTS "routing_provider" VARCHAR(30) NOT NULL DEFAULT 'openrouteservice';

-- 3. Location: optional Google Place ID for deduplicating Google Takeout / URL imports
ALTER TABLE "locations"
  ADD COLUMN IF NOT EXISTS "google_place_id" VARCHAR(255);

CREATE INDEX IF NOT EXISTS "locations_trip_id_google_place_id_idx"
  ON "locations" ("trip_id", "google_place_id");

-- 4. Photo: Google Photos ID for per-trip deduplication
ALTER TABLE "photos"
  ADD COLUMN IF NOT EXISTS "google_photos_id" VARCHAR(255);

CREATE UNIQUE INDEX IF NOT EXISTS "photos_trip_id_google_photos_id_key"
  ON "photos" ("trip_id", "google_photos_id");

-- 5. RouteCache: differentiate cached routes by provider
ALTER TABLE "route_cache"
  ADD COLUMN IF NOT EXISTS "provider" VARCHAR(30) NOT NULL DEFAULT 'openrouteservice';

DROP INDEX IF EXISTS "route_cache_from_lat_from_lon_to_lat_to_lon_profile_key";
DROP INDEX IF EXISTS "route_cache_coords_profile_unique";

CREATE UNIQUE INDEX IF NOT EXISTS "route_cache_coords_profile_provider_unique"
  ON "route_cache" ("from_lat", "from_lon", "to_lat", "to_lon", "profile", "provider");

-- 6. Vocabulary CHECK constraints
-- Google Photos imports are stored as 'local' files; google_photos_id records where they
-- came from. Convert rows written by an earlier version of this migration, then re-create
-- the constraint with its original vocabulary.
UPDATE "photos" SET "source" = 'local' WHERE "source" = 'google_photos';
ALTER TABLE "photos" DROP CONSTRAINT IF EXISTS "photos_source_check";
ALTER TABLE "photos" ADD CONSTRAINT "photos_source_check"
  CHECK ("source" IN ('local', 'immich')) NOT VALID;
ALTER TABLE "photos" VALIDATE CONSTRAINT "photos_source_check";

DO $$
DECLARE
  spec record;
  cname text;
  allowed text;
  predicate text;
BEGIN
  FOR spec IN
    SELECT * FROM (VALUES
      ('user_preferences', 'map_provider',       ARRAY['openstreetmap','google']),
      ('user_preferences', 'google_map_type',    ARRAY['roadmap','satellite','terrain','hybrid']),
      ('user_preferences', 'geocoding_provider', ARRAY['nominatim','google']),
      ('user_preferences', 'routing_provider',   ARRAY['openrouteservice','google']),
      ('route_cache',      'provider',           ARRAY['openrouteservice','google'])
    ) AS v(tbl, col, vals)
  LOOP
    cname := spec.tbl || '_' || spec.col || '_check';
    SELECT string_agg(quote_literal(x), ', ' ORDER BY x) INTO allowed FROM unnest(spec.vals) AS x;
    predicate := format('%I IN (%s)', spec.col, allowed);

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = cname AND conrelid = format('public.%I', spec.tbl)::regclass
    ) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%s) NOT VALID', spec.tbl, cname, predicate);
      EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', spec.tbl, cname);
    END IF;
  END LOOP;
END
$$;
