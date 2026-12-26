import { useState } from "react";
import { NavLink } from "react-router-dom";

function formatPrice(paise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(paise / 100);
}

export default function CheckoutPage() {
  const [cart] = useState(() => JSON.parse(localStorage.getItem("happywrap_cart") || "[]"));
  const [form, setForm] = useState({ name: "", phone: "", address: "", pincode: "" });
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const productItems = cart.filter((item) => item.productId);
  const subtotal = productItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          items: productItems.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            options: item.options || {}
          }))
        })
      });
      const text = await response.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
      if (!response.ok) throw new Error(data.error || "Could not create the order.");
      setOrder(data.order);
      localStorage.setItem("happywrap_cart", JSON.stringify(cart.filter((item) => !item.productId)));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  if (order) {
    const itemLines = order.items.map((item) => `${item.quantity} × ${item.name}`).join("\n");
    const message = `Hi HappyWrap! My order code is ${order.code}.\n\n${itemLines}\n\nTotal: ${formatPrice(order.total)}\n\nName: ${order.name}\nPhone: ${order.phone}\nAddress: ${order.address}, ${order.pincode}`;
    const whatsappUrl = `https://wa.me/919787778647?text=${encodeURIComponent(message)}`;
    return (
      <main className="checkout-page">
        <section className="order-confirmation" aria-labelledby="confirmation-title">
          <p className="eyebrow">Order saved</p>
          <h1 id="confirmation-title">{order.code}</h1>
          <p>Send this order on WhatsApp to start confirmation.</p>
          <div className="confirmation-total"><span>Current total</span><strong>{formatPrice(order.total)}</strong></div>
          <p className="confirmation-warning">This order is confirmed only after HappyWrap replies. Delivery charge and payment are agreed on WhatsApp.</p>
          <a className="button button-primary" href={whatsappUrl} target="_blank" rel="noopener noreferrer">Send order on WhatsApp <span aria-hidden="true">↗</span></a>
          <NavLink className="text-link" to="/shop">Continue shopping</NavLink>
        </section>
      </main>
    );
  }

  if (productItems.length === 0) {
    return (
      <main className="checkout-page">
        <section className="order-confirmation">
          <p className="eyebrow">Checkout</p>
          <h1>No priced items</h1>
          <p>Add a shop product before checkout. Custom magnet items need a real product price from admin.</p>
          <NavLink className="button button-primary" to="/shop">Go to shop</NavLink>
        </section>
      </main>
    );
  }

  return (
    <main className="checkout-page">
      <section className="checkout-heading">
        <p className="eyebrow">Guest checkout</p>
        <h1>Delivery details</h1>
      </section>
      <div className="checkout-layout">
        <form className="checkout-form" onSubmit={handleSubmit}>
          {error && <p className="form-error" role="alert">{error}</p>}
          <label>Name<input value={form.name} autoComplete="name" onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
          <label>Phone (10–15 digits)<input value={form.phone} inputMode="tel" autoComplete="tel" pattern="[0-9]{10,15}" onChange={(event) => setForm({ ...form, phone: event.target.value })} required /></label>
          <label>Address<textarea value={form.address} autoComplete="street-address" onChange={(event) => setForm({ ...form, address: event.target.value })} required /></label>
          <label>Pincode<input value={form.pincode} inputMode="numeric" autoComplete="postal-code" pattern="[0-9]{5,6}" onChange={(event) => setForm({ ...form, pincode: event.target.value })} required /></label>
          <button className="button button-primary" type="submit" disabled={loading}>{loading ? "Saving order…" : "Save order"}</button>
        </form>
        <aside className="cart-summary">
          <h2>Order summary</h2>
          {productItems.map((item) => <div key={item.key}><span>{item.quantity} × {item.name}</span><strong>{formatPrice(item.price * item.quantity)}</strong></div>)}
          <div><span>Subtotal</span><strong>{formatPrice(subtotal)}</strong></div>
          <p>Delivery charge will be agreed on WhatsApp.</p>
        </aside>
      </div>
    </main>
  );
}
