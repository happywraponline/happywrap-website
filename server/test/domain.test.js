import test from "node:test";
import assert from "node:assert/strict";
import { calculateOrderTotal, hasEnoughStock, workshopHasEnoughSeats } from "../src/domain.js";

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
