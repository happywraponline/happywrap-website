import { createHmac, timingSafeEqual } from "node:crypto";

export function calculateOrderTotal(items, productMap) {
  return items.reduce((total, item) => {
    const product = productMap.get(`${item.productId}:${item.variantId || ""}`) || productMap.get(item.productId);
    if (!product) throw new Error("Product unavailable");
    return total + product.price * item.quantity;
  }, 0);
}

export function hasEnoughStock(product, quantity) {
  return product.stockMode !== "IN_STOCK" || product.stock >= quantity;
}

export function workshopHasEnoughSeats(workshopSeats, alreadyConfirmed, requestedSeats) {
  return alreadyConfirmed + requestedSeats <= workshopSeats;
}

export function verifyRazorpaySignature(orderId, paymentId, signature, secret) {
  const expected = createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  const actual = Buffer.from(signature || "");
  const expectedBuffer = Buffer.from(expected);
  return actual.length === expectedBuffer.length && timingSafeEqual(actual, expectedBuffer);
}

export function verifyWebhookSignature(rawBody, signature, secret) {
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const actual = Buffer.from(signature || "");
  const expectedBuffer = Buffer.from(expected);
  return actual.length === expectedBuffer.length && timingSafeEqual(actual, expectedBuffer);
}

export function isPaymentAlreadyProcessed(order) {
  return order?.paymentStatus === "PAID" || order?.stockReduced === true;
}
