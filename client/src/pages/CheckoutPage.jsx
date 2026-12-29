import { useState } from "react";
import { NavLink } from "react-router-dom";
import { useCart } from "../CartContext";
import { getSupabaseAccessToken } from "../supabase";
import { useAccount } from "../AccountContext";

function formatPrice(paise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(paise / 100);
}

export default function CheckoutPage() {
  const { items: cart, replaceCart } = useCart();
  const { session } = useAccount();
  const [form, setForm] = useState({
    name: session?.user?.user_metadata?.full_name || "",
    email: session?.user?.email || "",
    phone: "",
    address: "",
    pincode: ""
  });
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const checkoutItems = cart.filter((item) => (item.productId || item.bundleId) && item.orderMode !== "WHATSAPP");
  const subtotal = checkoutItems.reduce((sum, item) => sum + (item.price + (item.shippingFee || 0)) * item.quantity, 0);

  function loadRazorpayScript() {
    if (window.Razorpay) return Promise.resolve(true);
    return new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          accessToken: await getSupabaseAccessToken(),
          items: checkoutItems.map((item) => ({
            ...(item.productId ? { productId: item.productId } : { bundleId: item.bundleId, uploadIds: item.uploadIds || [] }),
            ...(item.variantId ? { variantId: item.variantId } : {}),
            quantity: item.quantity,
            options: item.options || {},
            ...(item.uploadId ? { uploadId: item.uploadId } : {})
          }))
        })
      });
      const text = await response.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
      if (!response.ok) throw new Error(data.error || "Could not create the order.");

      const loaded = await loadRazorpayScript();
      if (!loaded) throw new Error("Payment checkout could not be loaded. Please retry.");

      const options = {
        key: data.keyId,
        amount: data.amount,
        currency: "INR",
        order_id: data.razorpayOrderId,
        name: "HappyWrap",
        description: "Test payment — no money is charged",
        prefill: {
          name: form.name,
          email: form.email,
          contact: form.phone
        },
        handler: async (payment) => {
          try {
            const verifyResponse = await fetch("/api/checkout/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payment)
            });
            const verifyText = await verifyResponse.text();
            let verified = {};
            try { verified = verifyText ? JSON.parse(verifyText) : {}; } catch { verified = {}; }
            if (!verifyResponse.ok) throw new Error(verified.error || "Payment verification failed.");
            replaceCart([]);
            setOrder({
              code: verified.orderCode,
              total: verified.total,
              items: verified.items || []
            });
          } catch (verificationError) {
            setError(verificationError.message);
          }
        },
        modal: {
          ondismiss: () => setError("Payment was dismissed. You can retry when ready.")
        },
        theme: {
          color: "#009ea8"
        }
      };
      const checkout = new window.Razorpay(options);
      checkout.on("payment.failed", () => {
        setError("Payment failed. Please retry.");
      });
      checkout.open();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  if (order) {
    return (
      <main className="checkout-page">
        <section className="order-confirmation" aria-labelledby="confirmation-title">
          <p className="eyebrow">Payment verified</p>
          <h1 id="confirmation-title">{order.code}</h1>
          <p>{order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}</p>
          <div className="confirmation-total"><span>Current total</span><strong>{formatPrice(order.total)}</strong></div>
          <p className="confirmation-warning"><strong>Test payment: no money was charged.</strong></p>
          <NavLink className="text-link" to="/shop">Continue shopping</NavLink>
        </section>
      </main>
    );
  }

  if (checkoutItems.length === 0) {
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
        <p className="test-mode-note">Test mode only: no real money is taken. Delivery charge is not included.</p>
      </section>
      <div className="checkout-layout">
        <form className="checkout-form" onSubmit={handleSubmit}>
          {error && <p className="form-error" role="alert">{error}</p>}
          <label>Name<input value={form.name} autoComplete="name" onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
          <label>Email<input type="email" value={form.email} autoComplete="email" onChange={(event) => setForm({ ...form, email: event.target.value })} required /></label>
          <label>Phone (10–15 digits)<input value={form.phone} inputMode="tel" autoComplete="tel" pattern="[0-9]{10,15}" onChange={(event) => setForm({ ...form, phone: event.target.value })} required /></label>
          <label>Address<textarea value={form.address} autoComplete="street-address" onChange={(event) => setForm({ ...form, address: event.target.value })} required /></label>
          <label>Pincode<input value={form.pincode} inputMode="numeric" autoComplete="postal-code" pattern="[0-9]{5,6}" onChange={(event) => setForm({ ...form, pincode: event.target.value })} required /></label>
          <button className="button button-primary" type="submit" disabled={loading}>{loading ? "Opening payment…" : "Pay with Razorpay test mode"}</button>
        </form>
        <aside className="cart-summary">
          <h2>Order summary</h2>
          {checkoutItems.map((item) => <div key={item.key}><span>{item.quantity} × {item.name}</span><strong>{formatPrice((item.price + (item.shippingFee || 0)) * item.quantity)}</strong></div>)}
          <div><span>Subtotal</span><strong>{formatPrice(subtotal)}</strong></div>
          <p>Delivery charge is not included.</p>
        </aside>
      </div>
    </main>
  );
}
