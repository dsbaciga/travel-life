-- Calendar day a food log entry belongs to. Nullable: existing entries stay undated
-- and clients place them by their linked activity, then by when they were logged.
ALTER TABLE "food_log_entries" ADD COLUMN "date" DATE;
