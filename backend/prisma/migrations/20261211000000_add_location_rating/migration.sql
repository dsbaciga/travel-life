-- A 1-5 star rating of a place, shared with everyone on the trip (never the public page), set from the "Wrap up this trip" flow or the place
-- form. Nullable: null means "not rated". Additive, so existing rows and older backups are fine.

-- AlterTable
ALTER TABLE "locations" ADD COLUMN "rating" INTEGER;

-- Constraint Prisma cannot express (documented in schema.prisma).
ALTER TABLE "locations" ADD CONSTRAINT "locations_rating_range_check"
  CHECK ("rating" IS NULL OR ("rating" >= 1 AND "rating" <= 5));
