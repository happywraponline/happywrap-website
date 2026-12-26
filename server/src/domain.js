export function calculateOrderTotal(items, productMap) {
  return items.reduce((total, item) => {
    const product = productMap.get(item.productId);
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
