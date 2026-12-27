CREATE TYPE "BookingType" AS ENUM ('WORKSHOP', 'EVENT');
CREATE TYPE "BookingStatus" AS ENUM ('PENDING', 'PAID', 'CANCELLED', 'NEEDS_ATTENTION');
CREATE TYPE "EventSlot" AS ENUM ('MORNING', 'EVENING', 'ENTIRE_DAY');

ALTER TABLE "Workshop"
ADD COLUMN "title" TEXT NOT NULL DEFAULT 'Workshop',
ADD COLUMN "slug" TEXT,
ADD COLUMN "description" TEXT NOT NULL DEFAULT '',
ADD COLUMN "posterImage" TEXT NOT NULL DEFAULT '',
ADD COLUMN "startTime" TEXT NOT NULL DEFAULT '',
ADD COLUMN "endTime" TEXT NOT NULL DEFAULT '';

UPDATE "Workshop"
SET "slug" = 'workshop-' || lower(replace(regexp_replace("venue", '[^a-zA-Z0-9]+', '-', 'g'), '--', '-'))
WHERE "slug" IS NULL;

ALTER TABLE "Workshop"
ALTER COLUMN "slug" SET NOT NULL;

CREATE UNIQUE INDEX "Workshop_slug_key" ON "Workshop"("slug");

CREATE TABLE "Booking" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "type" "BookingType" NOT NULL,
  "workshopId" TEXT,
  "customerName" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "details" JSONB NOT NULL,
  "total" INTEGER NOT NULL,
  "advance" INTEGER NOT NULL DEFAULT 0,
  "balance" INTEGER NOT NULL DEFAULT 0,
  "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
  "bookingStatus" "BookingStatus" NOT NULL DEFAULT 'PENDING',
  "razorpayOrderId" TEXT,
  "razorpayPaymentId" TEXT,
  "holdExpiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Booking_code_key" ON "Booking"("code");
CREATE UNIQUE INDEX "Booking_razorpayOrderId_key" ON "Booking"("razorpayOrderId");
CREATE INDEX "Booking_type_workshopId_bookingStatus_idx"
ON "Booking"("type", "workshopId", "bookingStatus");

ALTER TABLE "Booking"
ADD CONSTRAINT "Booking_workshopId_fkey"
FOREIGN KEY ("workshopId") REFERENCES "Workshop"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "EventSettings" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "advancePercent" INTEGER NOT NULL DEFAULT 90,
  "travelFee" INTEGER NOT NULL DEFAULT 0,
  "baseCity" TEXT NOT NULL DEFAULT '',
  "extraPiecePrice" INTEGER NOT NULL DEFAULT 0,
  "eventTypes" JSONB NOT NULL DEFAULT '[]',
  "faq" JSONB NOT NULL DEFAULT '[]',
  "blockedDates" JSONB NOT NULL DEFAULT '[]',
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EventSettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EventPackage" (
  "id" TEXT NOT NULL,
  "settingsId" TEXT NOT NULL DEFAULT 'default',
  "size" "MagnetSize" NOT NULL,
  "label" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT false,
  "order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "EventPackage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EventPackage_settingsId_size_key"
ON "EventPackage"("settingsId", "size");
CREATE INDEX "EventPackage_settingsId_active_order_idx"
ON "EventPackage"("settingsId", "active", "order");

ALTER TABLE "EventPackage"
ADD CONSTRAINT "EventPackage_settingsId_fkey"
FOREIGN KEY ("settingsId") REFERENCES "EventSettings"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "EventTier" (
  "id" TEXT NOT NULL,
  "packageId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "minPieces" INTEGER NOT NULL,
  "maxPieces" INTEGER,
  "pricePerPiece" INTEGER NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "EventTier_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EventTier_packageId_active_idx"
ON "EventTier"("packageId", "active");

ALTER TABLE "EventTier"
ADD CONSTRAINT "EventTier_packageId_fkey"
FOREIGN KEY ("packageId") REFERENCES "EventPackage"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "EventSlotHold" (
  "id" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL,
  "slot" "EventSlot" NOT NULL,
  "bookingId" TEXT NOT NULL,
  CONSTRAINT "EventSlotHold_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EventSlotHold_date_slot_key"
ON "EventSlotHold"("date", "slot");
CREATE INDEX "EventSlotHold_date_slot_idx"
ON "EventSlotHold"("date", "slot");

ALTER TABLE "EventSlotHold"
ADD CONSTRAINT "EventSlotHold_bookingId_fkey"
FOREIGN KEY ("bookingId") REFERENCES "Booking"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
