-- The currency new costs on a trip start in (ISO 4217), separate from budget_currency, which only says what the
-- budget amount is in. Nullable: null means "not chosen". Additive, so existing rows and older backups are fine.

-- AlterTable
ALTER TABLE "trips" ADD COLUMN "default_currency" VARCHAR(3);
