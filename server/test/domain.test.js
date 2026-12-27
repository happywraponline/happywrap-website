import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  calculateOrderTotal,
  hasEnoughStock,
  workshopHasEnoughSeats,
  isPaymentAlreadyProcessed,
  verifyRazorpaySignature,
  verifyWebhookSignature
} from "../src/domain.js";

test("calculateOrderTotal uses database prices in paise", () => {
  const products = new Map([
    ["magnet", { price: 49900 }],
    ["gift", { price: 125000 }]
  ]);
  const total = calculateOrderTotal([
    { productId: "magnet", quantity: 2 },
    { productId: "gift", quantity: 1 }
  ], products);
  assert.equal(total, 224800);
});

test("calculateOrderTotal rejects missing products", () => {
  assert.throws(
    () => calculateOrderTotal([{ productId: "missing", quantity: 1 }], new Map()),
    /Product unavailable/
  );
});

test("hasEnoughStock permits made-to-order and blocks insufficient stock", () => {
  assert.equal(hasEnoughStock({ stockMode: "MADE_TO_ORDER", stock: 0 }, 99), true);
  assert.equal(hasEnoughStock({ stockMode: "IN_STOCK", stock: 2 }, 3), false);
  assert.equal(hasEnoughStock({ stockMode: "IN_STOCK", stock: 3 }, 3), true);
});

test("workshop seat calculation blocks overbooking", () => {
  assert.equal(workshopHasEnoughSeats(20, 12, 8), true);
  assert.equal(workshopHasEnoughSeats(20, 12, 9), false);
});

test("Razorpay payment signature rejects tampering", () => {
  const secret = "test_secret";
  const orderId = "order_test";
  const paymentId = "pay_test";
  const signature = createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
  assert.equal(verifyRazorpaySignature(orderId, paymentId, signature, secret), true);
  assert.equal(verifyRazorpaySignature(orderId, `${paymentId}tampered`, signature, secret), false);
});

test("Razorpay webhook signature checks raw body", () => {
  const secret = "webhook_secret";
  const rawBody = Buffer.from("{\"event\":\"payment.captured\"}");
  const signature = createHmac("sha256", secret).update(rawBody).digest("hex");
  assert.equal(verifyWebhookSignature(rawBody, signature, secret), true);
  assert.equal(verifyWebhookSignature(Buffer.from(rawBody.toString().replace("captured", "failed")), signature, secret), false);
});

test("database price wins over browser tampering", () => {
  const products = new Map([["product-1", { price: 49900 }]]);
  const total = calculateOrderTotal([
    { productId: "product-1", quantity: 1, variantId: null, browserPrice: 1 }
  ], products);
  assert.equal(total, 49900);
});

test("double verification helper is represented by paid state guards", () => {
  assert.equal(isPaymentAlreadyProcessed({ paymentStatus: "PAID", stockReduced: false }), true);
  assert.equal(isPaymentAlreadyProcessed({ paymentStatus: "PENDING", stockReduced: true }), true);
  assert.equal(isPaymentAlreadyProcessed({ paymentStatus: "PENDING", stockReduced: false }), false);
});
