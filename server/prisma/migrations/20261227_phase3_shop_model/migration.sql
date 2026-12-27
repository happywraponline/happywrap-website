CREATE TYPE "CategoryOrderMode" AS ENUM ('CART', 'WHATSAPP');
CREATE TYPE "MagnetTheme" AS ENUM ('RELIGION', 'CHARACTERS', 'QUOTE', 'OTHERS');
CREATE TYPE "MagnetSize" AS ENUM ('SQUARE_50', 'RECTANGLE_63_89');

ALTER TABLE "Category"
ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "orderMode" "CategoryOrderMode" NOT NULL DEFAULT 'CART';

UPDATE "Category"
SET "sortOrder" = 1, "orderMode" = 'CART'
WHERE "slug" = 'fridge-magnets';

UPDATE "Category"
SET "sortOrder" = 2, "orderMode" = 'WHATSAPP'
WHERE "slug" = 'personalised-gifts';

UPDATE "Category"
SET "sortOrder" = 3, "orderMode" = 'WHATSAPP'
WHERE "slug" = '3d-printed-gifts';

UPDATE "Category"
SET "sortOrder" = 4, "orderMode" = 'CART'
WHERE "slug" = 'machines-and-materials';

ALTER TABLE "Product"
ADD COLUMN "magnetTheme" "MagnetTheme";

CREATE TABLE "ProductVariant" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "stock" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ProductVariant_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ProductVariant_productId_active_idx"
ON "ProductVariant"("productId", "active");

ALTER TABLE "ProductVariant"
ADD CONSTRAINT "ProductVariant_productId_fkey"
FOREIGN KEY ("productId") REFERENCES "Product"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "MagnetBundle" (
    "id" TEXT NOT NULL,
    "size" "MagnetSize" NOT NULL,
    "pieces" INTEGER NOT NULL,
    "price" INTEGER NOT NULL DEFAULT 0,
    "shippingFee" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MagnetBundle_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MagnetBundle_size_pieces_key"
ON "MagnetBundle"("size", "pieces");

CREATE INDEX "MagnetBundle_size_active_order_idx"
ON "MagnetBundle"("size", "active", "order");
