import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { readCart, writeCart } from "./cartStorage";

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => readCart());

  useEffect(() => {
    const syncFromStorage = (event) => {
      if (event.key === "happywrap_cart") setItems(readCart());
    };
    window.addEventListener("storage", syncFromStorage);
    return () => window.removeEventListener("storage", syncFromStorage);
  }, []);

  function updateItems(next) {
    setItems(next);
    writeCart(next);
  }

  function replaceCart(next) {
    updateItems(next);
  }

  function removeItem(key) {
    updateItems(items.filter((item) => item.key !== key));
  }

  function changeQuantity(key, quantity) {
    updateItems(items.map((item) => (
      item.key === key ? { ...item, quantity: Math.max(1, quantity) } : item
    )));
  }

  function addItem(item) {
    const existing = items.find((candidate) => candidate.key === item.key);
    const next = existing
      ? items.map((candidate) => (
          candidate.key === item.key
            ? { ...candidate, quantity: candidate.quantity + item.quantity }
            : candidate
        ))
      : [...items, item];
    updateItems(next);
  }

  const value = useMemo(() => ({
    items,
    replaceCart,
    removeItem,
    changeQuantity,
    addItem,
    itemCount: items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0)
  }), [items]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside CartProvider");
  return context;
}
