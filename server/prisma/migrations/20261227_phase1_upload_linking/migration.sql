-- Additive change: allow active uploads to have no deletion date.
ALTER TABLE "Upload"
ALTER COLUMN "deleteAfterAt" DROP NOT NULL;

-- Database-backed upload signature/register limits.
CREATE TABLE "ApiRateLimit" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApiRateLimit_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ApiRateLimit_key_action_key"
ON "ApiRateLimit"("key", "action");

CREATE INDEX "ApiRateLimit_windowStart_idx"
ON "ApiRateLimit"("windowStart");
