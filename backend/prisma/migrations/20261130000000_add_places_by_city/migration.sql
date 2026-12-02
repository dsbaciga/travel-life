-- "Places by city": every item can point at ONE place (a Location of the same trip), and a trip
-- is browsed by the city its places sit in.
--
-- 1. locations.city (+ city_looked_up_at, used by the background reverse-geocode job) and an
--    index to group a trip's places by country and city.
-- 2. photos.location_id and journal_entries.location_id, real foreign keys like activities,
--    lodging, custom_items, food_log_entries and transportation already have (ON DELETE SET NULL).
-- 3. The entity_links rows that expressed "this photo / journal entry is at this place" are moved
--    onto the FK. Per entity ONE link is chosen (TAKEN_AT for a photo, DOCUMENTS for a journal
--    entry, then the lowest link id) and deleted; any further place links stay as ordinary links,
--    so nothing is lost.
--
-- No network calls here. City values are filled by the application: parsed from the address text
-- first, then reverse geocoded in a slow background job (services/cityBackfill.service.ts).
-- The AFTER DELETE triggers from 20261120000000 already cover photos, journal entries and
-- locations, so they are unchanged.

-- AlterTable
ALTER TABLE "locations" ADD COLUMN "city" VARCHAR(200);
ALTER TABLE "locations" ADD COLUMN "city_looked_up_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "photos" ADD COLUMN "location_id" INTEGER;

-- AlterTable
ALTER TABLE "journal_entries" ADD COLUMN "location_id" INTEGER;

-- CreateIndex
CREATE INDEX "locations_trip_id_country_code_city_idx" ON "locations"("trip_id", "country_code", "city");

-- CreateIndex
CREATE INDEX "photos_location_id_idx" ON "photos"("location_id");

-- CreateIndex
CREATE INDEX "journal_entries_location_id_idx" ON "journal_entries"("location_id");

-- AddForeignKey
ALTER TABLE "photos" ADD CONSTRAINT "photos_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Backfill from entity_links.
--
-- Candidates: a link joining a PHOTO or JOURNAL_ENTRY to a LOCATION of the SAME trip, in either
-- direction and with any relationship. Per entity, prefer TAKEN_AT (photo) / DOCUMENTS (journal
-- entry), then the lowest link id. Links to a location of a different trip are never used and
-- are left alone.
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE "_places_candidates" AS
SELECT
  el."id" AS "link_id",
  CASE WHEN el."source_type" IN ('PHOTO', 'JOURNAL_ENTRY') THEN el."source_type" ELSE el."target_type" END AS "entity_type",
  CASE WHEN el."source_type" IN ('PHOTO', 'JOURNAL_ENTRY') THEN el."source_id" ELSE el."target_id" END AS "entity_id",
  CASE WHEN el."source_type" = 'LOCATION' THEN el."source_id" ELSE el."target_id" END AS "location_id",
  el."relationship" AS "relationship"
FROM "entity_links" el
WHERE (el."source_type" IN ('PHOTO', 'JOURNAL_ENTRY') AND el."target_type" = 'LOCATION')
   OR (el."source_type" = 'LOCATION' AND el."target_type" IN ('PHOTO', 'JOURNAL_ENTRY'));

CREATE TEMP TABLE "_places_chosen" AS
SELECT ranked."link_id", ranked."entity_type", ranked."entity_id", ranked."location_id"
FROM (
  SELECT
    c."link_id", c."entity_type", c."entity_id", c."location_id",
    ROW_NUMBER() OVER (
      PARTITION BY c."entity_type", c."entity_id"
      ORDER BY
        (   (c."entity_type" = 'PHOTO' AND c."relationship" = 'TAKEN_AT')
         OR (c."entity_type" = 'JOURNAL_ENTRY' AND c."relationship" = 'DOCUMENTS')) DESC,
        c."link_id" ASC
    ) AS "rn"
  FROM "_places_candidates" c
  JOIN "locations" loc ON loc."id" = c."location_id"
  LEFT JOIN "photos" p ON c."entity_type" = 'PHOTO' AND p."id" = c."entity_id"
  LEFT JOIN "journal_entries" j ON c."entity_type" = 'JOURNAL_ENTRY' AND j."id" = c."entity_id"
  WHERE loc."trip_id" = COALESCE(p."trip_id", j."trip_id")
) ranked
WHERE ranked."rn" = 1;

UPDATE "photos" p
SET "location_id" = ch."location_id"
FROM "_places_chosen" ch
WHERE ch."entity_type" = 'PHOTO' AND ch."entity_id" = p."id";

UPDATE "journal_entries" j
SET "location_id" = ch."location_id"
FROM "_places_chosen" ch
WHERE ch."entity_type" = 'JOURNAL_ENTRY' AND ch."entity_id" = j."id";

-- Only the chosen link is replaced by the FK.
DELETE FROM "entity_links" WHERE "id" IN (SELECT "link_id" FROM "_places_chosen");

-- Verify the backfill; abort the whole migration on any disagreement.
DO $$
DECLARE
  chosen_photos INTEGER;
  chosen_entries INTEGER;
  filled_photos INTEGER;
  filled_entries INTEGER;
  bad_cross_trip INTEGER;
  leftover_chosen INTEGER;
BEGIN
  SELECT count(*) INTO chosen_photos FROM "_places_chosen" WHERE "entity_type" = 'PHOTO';
  SELECT count(*) INTO chosen_entries FROM "_places_chosen" WHERE "entity_type" = 'JOURNAL_ENTRY';
  SELECT count(*) INTO filled_photos FROM "photos" WHERE "location_id" IS NOT NULL;
  SELECT count(*) INTO filled_entries FROM "journal_entries" WHERE "location_id" IS NOT NULL;

  IF chosen_photos <> filled_photos THEN
    RAISE EXCEPTION 'Places backfill mismatch: % photos chosen but % have location_id', chosen_photos, filled_photos;
  END IF;
  IF chosen_entries <> filled_entries THEN
    RAISE EXCEPTION 'Places backfill mismatch: % journal entries chosen but % have location_id', chosen_entries, filled_entries;
  END IF;

  SELECT count(*) INTO bad_cross_trip FROM (
    SELECT p."id" FROM "photos" p JOIN "locations" loc ON loc."id" = p."location_id" WHERE loc."trip_id" <> p."trip_id"
    UNION ALL
    SELECT j."id" FROM "journal_entries" j JOIN "locations" loc ON loc."id" = j."location_id" WHERE loc."trip_id" <> j."trip_id"
  ) x;
  IF bad_cross_trip <> 0 THEN
    RAISE EXCEPTION 'Places backfill: % rows point at a location of another trip', bad_cross_trip;
  END IF;

  SELECT count(*) INTO leftover_chosen FROM "entity_links" WHERE "id" IN (SELECT "link_id" FROM "_places_chosen");
  IF leftover_chosen <> 0 THEN
    RAISE EXCEPTION 'Places backfill: % chosen links were not deleted', leftover_chosen;
  END IF;
END $$;

DROP TABLE "_places_chosen";
DROP TABLE "_places_candidates";
