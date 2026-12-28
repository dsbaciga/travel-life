-- Whether this user sees the budget, expenses and costs. Additive; everyone keeps seeing them.
ALTER TABLE "user_preferences" ADD COLUMN "show_budget" BOOLEAN NOT NULL DEFAULT true;
