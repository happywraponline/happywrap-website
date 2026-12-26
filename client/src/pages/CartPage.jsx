import { useState } from "react";
import { NavLink } from "react-router-dom";

function formatPrice(paise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(paise / 100);
}

export default function CartPage() {
  const [items, setItems] = useState(() => JSON.parse(localStorage.getItem("happywrap_cart") || "[]"));

  function save(next) {
    setItems(next);
    localStorage.setItem("happywrap_cart", JSON.stringify(next));
  }

  function removeItem(key) {
    save(items.filter((item) => item.key !== key));
  }

  function changeQuantity(key, quantity) {
    save(items.map((item) => item.key === key ? { ...item, quantity: Math.max(1, quantity) } : item));
  }

  const productItems = items.filter((item) => item.productId);
  const unpricedItems = items.filter((item) => !item.productId);
  const subtotal = productItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

  return (
    <main className="cart-page">
      <section className="cart-heading">
        <p className="eyebrow">Your HappyWrap bag</p>
        <h1>Cart</h1>
      </section>

      {items.length === 0 ? (
        <div className="state-message">
          <p>Your cart is empty.</p>
          <NavLink className="button button-primary" to="/shop">Explore the shop</NavLink>
        </div>
      ) : (
        <div className="cart-layout">
          <div className="cart-items">
            {items.map((item) => (
              <article className="cart-item" key={item.key}>
                <div className="cart-item-mark" aria-hidden="true">HW</div>
                <div className="cart-item-copy">
                  <h2>{item.name}</h2>
                  {Object.entries(item.options || {}).map(([name, value]) => (
                    <p key={name}>{name}: {String(value)}</p>
                  ))}
                  {item.photoPublicId && <p>Custom photo uploaded privately</p>}
                </div>
                {item.productId ? (
                  <div className="cart-quantity">
                    <button type="button" aria-label={`Decrease ${item.name}`} onClick={() => changeQuantity(item.key, item.quantity - 1)}>−</button>
                    <span>{item.quantity}</span>
                    <button type="button" aria-label={`Increase ${item.name}`} onClick={() => changeQuantity(item.key, item.quantity + 1)}>+</button>
                  </div>
                ) : <span className="quote-label">Quote required</span>}
                <strong>{item.productId ? formatPrice(item.price * item.quantity) : "Not priced"}</strong>
                <button type="button" className="cart-remove" onClick={() => removeItem(item.key)}>Remove</button>
              </article>
            ))}
          </div>

          <aside className="cart-summary">
            <h2>Order summary</h2>
            <div><span>Subtotal</span><strong>{formatPrice(subtotal)}</strong></div>
            <p>Delivery charge and payment are agreed on WhatsApp.</p>
            {unpricedItems.length > 0 && <p className="form-error">Custom magnet items need a real product and price from admin before checkout.</p>}
            {productItems.length > 0
              ? <NavLink className="button button-primary" to="/checkout">Continue to checkout</NavLink>
              : <button className="button button-primary" type="button" disabled>Checkout unavailable</button>}
          </aside>
        </div>
      )}
    </main>
  );
}
