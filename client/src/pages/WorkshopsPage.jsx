import { useEffect, useState } from "react";
import { NavLink, useParams } from "react-router-dom";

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

function formatPrice(paise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(paise / 100);
}

function workshopPosterUrl(workshop) {
  if (workshop.posterPublicId) {
    return `https://res.cloudinary.com/${import.meta.env.VITE_CLOUDINARY_CLOUD_NAME}/image/upload/f_auto,q_auto,w_1200/${workshop.posterPublicId}`;
  }
  return workshop.posterImage || "";
}

export default function WorkshopsPage() {
  const { slug } = useParams();
  const [workshops, setWorkshops] = useState([]);
  const [workshop, setWorkshop] = useState(null);
  const [seatsLeft, setSeatsLeft] = useState(null);
  const [soldOut, setSoldOut] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [success, setSuccess] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const url = slug ? `/api/workshops/${encodeURIComponent(slug)}` : "/api/workshops";
        const response = await fetch(url, { signal: controller.signal });
        const text = await response.text();
        const data = text ? JSON.parse(text) : {};
        if (!response.ok) throw new Error(data.error || "Could not load workshops.");
        if (slug) {
          setWorkshop(data.workshop);
          setSoldOut(data.soldOut);
          setSeatsLeft(data.seatsLeft);
        } else {
          setWorkshops(data.workshops || []);
        }
      } catch (requestError) {
        if (requestError.name !== "AbortError") setError(requestError.message);
      } finally {
        setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [slug]);

  async function bookSeat(event) {
    event.preventDefault();
    setError("");
    try {
      const response = await fetch("/api/bookings/workshop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workshopId: workshop.id, ...form })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not hold a seat.");
      const loaded = await loadRazorpayScript();
      if (!loaded) throw new Error("Payment checkout could not be loaded.");
      const checkout = new window.Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: "INR",
        order_id: data.razorpayOrderId,
        name: "HappyWrap",
        description: "Test workshop booking",
        prefill: { name: form.name, email: form.email, contact: form.phone },
        handler: async (payment) => {
          const verify = await fetch("/api/bookings/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payment)
          });
          const verified = await verify.json();
          if (!verify.ok) throw new Error(verified.error || "Verification failed.");
          setSuccess({ ...verified, workshop });
        },
        modal: { ondismiss: () => setError("Payment was dismissed. You can retry.") },
        theme: { color: "#009ea8" }
      });
      checkout.on("payment.failed", () => setError("Payment failed. Please retry."));
      checkout.open();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  if (success) {
    const message = `Hi HappyWrap! My workshop booking code is ${success.bookingCode}. Workshop: ${success.workshop.title || success.workshop.venue}. Name: ${success.customerName || form.name}.`;
    return (
      <main className="workshop-detail-page">
        <section className="booking-confirmation">
          <p className="eyebrow">Booking confirmed</p>
          <h1>{success.bookingCode}</h1>
          <p>Test payment only — no money was charged.</p>
          <a className="button button-primary" href={`https://wa.me/919787778647?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">WhatsApp HappyWrap</a>
        </section>
      </main>
    );
  }

  if (loading) return <main className="workshop-page"><p className="state-message" role="status">Loading workshops…</p></main>;
  if (error) return <main className="workshop-page"><p className="state-message form-error" role="alert">{error}</p></main>;

  if (!slug) {
    return (
      <main className="workshop-page">
        <nav className="breadcrumb" aria-label="Breadcrumb"><NavLink to="/">Home</NavLink><span>/</span><span>Workshop</span></nav>
        <section className="workshop-heading">
          <p className="eyebrow">Learn and create</p>
          <h1>Upcoming workshops</h1>
        </section>
        {workshops.length === 0 ? (
          <p className="state-message">No upcoming workshops are listed yet.</p>
        ) : (
          <div className="workshop-card-list">
            {workshops.map((item) => (
              <NavLink className="workshop-card" to={`/workshops/${item.slug}`} key={item.id}>
                <div>{workshopPosterUrl(item) ? <img src={workshopPosterUrl(item)} alt="" /> : <span aria-hidden="true">WORKSHOP</span>}</div>
                <h2>{item.title || item.venue}</h2>
                <p>{new Date(item.date).toLocaleDateString("en-IN", { dateStyle: "medium"})}</p>
              </NavLink>
            ))}
          </div>
        )}
      </main>
    );
  }

  if (!workshop) return <main className="workshop-page"><p className="state-message form-error">Workshop not found.</p></main>;

  return (
    <main className="workshop-detail-page">
      <nav className="breadcrumb" aria-label="Breadcrumb"><NavLink to="/">Home</NavLink><span>/</span><NavLink to="/workshops">Workshop</NavLink></nav>
      <section className="workshop-detail-grid">
        <div className="workshop-poster">
          {workshopPosterUrl(workshop) ? <img src={workshopPosterUrl(workshop)} alt={workshop.title || workshop.venue} /> : <span>WORKSHOP</span>}
        </div>
        <div className="workshop-info">
          <h1>{workshop.title || workshop.venue}</h1>
          <p className="workshop-description">{workshop.description}</p>
          <div className="workshop-info-grid">
            <article><span>Date</span><strong>{new Date(workshop.date).toLocaleDateString("en-IN", { dateStyle: "medium"})}</strong></article>
            <article><span>Time</span><strong>{workshop.startTime || "To be confirmed"}{workshop.endTime ? ` – ${workshop.endTime}` : ""}</strong></article>
            <article><span>Venue</span><strong>{workshop.venue}</strong></article>
            <article><span>Price</span><strong>{formatPrice(workshop.price)}</strong></article>
          </div>
          {soldOut ? (
            <div className="book-seat-card sold-out"><h2>Sold out</h2><p>{Math.max(0, seatsLeft || 0)} seats left</p></div>
          ) : (
            <form className="book-seat-card" onSubmit={bookSeat}>
              <h2>Book Your Seat</h2>
              {error && <p className="form-error" role="alert">{error}</p>}
              <label>Your Name<input value={form.name} autoComplete="name" onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
              <label>Email Address<input type="email" value={form.email} autoComplete="email" onChange={(event) => setForm({ ...form, email: event.target.value })} required /></label>
              <label>WhatsApp Number<input inputMode="tel" pattern="[0-9]{10,15}" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} required /></label>
              <button className="button button-primary" type="submit">Book Live Session • {formatPrice(workshop.price)}</button>
              <small>Test payment only. No real money is charged.</small>
            </form>
          )}
        </div>
      </section>
    </main>
  );
}
