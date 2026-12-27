export function readCart() {
  try {
    const value = localStorage.getItem("happywrap_cart");
    if (!value) return [];
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeCart(items) {
  try {
    localStorage.setItem("happywrap_cart", JSON.stringify(items));
  } catch {
    // The page remains usable if storage is unavailable or full.
  }
}
