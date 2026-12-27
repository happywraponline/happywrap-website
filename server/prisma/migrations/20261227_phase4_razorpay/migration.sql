CREATE TYPE "PaymentStatus" AS ENUM (
  'PENDING',
  'PAID',
  'FAILED',
  'CANCELLED',
  'NEEDS_ATTENTION'
);

ALTER TABLE "Order"
ADD COLUMN "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN "razorpayOrderId" TEXT,
ADD COLUMN "razorpayPaymentId" TEXT,
ADD COLUMN "stockReduced" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX "Order_razorpayOrderId_key"
ON "Order"("razorpayOrderId");

ALTER TABLE "OrderItem"
ADD COLUMN "variantId" TEXT,
ADD COLUMN "variantLabel" TEXT;
