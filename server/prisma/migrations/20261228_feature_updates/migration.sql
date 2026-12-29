ALTER TABLE "Category"
ADD COLUMN "showInHome" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "imagePublicId" TEXT NOT NULL DEFAULT '';

UPDATE "Category"
SET "showInHome" = true
WHERE "slug" IN ('fridge-magnets', 'personalised-gifts', '3d-printed-gifts');

ALTER TABLE "Product"
ADD COLUMN "compareAtPrice" INTEGER;

ALTER TABLE "ProductVariant"
ADD COLUMN "compareAtPrice" INTEGER;

ALTER TABLE "Order"
ADD COLUMN "userId" TEXT,
ADD COLUMN "customerEmail" TEXT;

CREATE INDEX "Order_userId_idx" ON "Order"("userId");

ALTER TABLE "Workshop"
ADD COLUMN "posterPublicId" TEXT NOT NULL DEFAULT '';
