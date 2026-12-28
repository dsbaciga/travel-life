-- Browsers connected to the save-a-link extension. Each has its own long-lived, revocable token, of which only the
-- SHA-256 is stored. Additive: one new table, nothing existing is changed.

-- CreateTable
CREATE TABLE "browser_extension_connections" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3),

    CONSTRAINT "browser_extension_connections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "browser_extension_connections_token_hash_key" ON "browser_extension_connections"("token_hash");

-- CreateIndex
CREATE INDEX "browser_extension_connections_user_id_idx" ON "browser_extension_connections"("user_id");

-- AddForeignKey
ALTER TABLE "browser_extension_connections" ADD CONSTRAINT "browser_extension_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
