import { useEffect, useState } from "react";

function formatPrice(paise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(paise / 100);
}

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

export default function EventsPage() {
  const [settings, setSettings] = useState({
    advancePercent: 90,
    travelFee: 0,
    baseCity: "",
    extraPiecePrice: 0,
    eventTypes: [],
    faq: [],
    blockedDates: []
  });
  const [packages, setPackages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(null);
  const [openFaq, setOpenFaq] = useState(null);
  const [form, setForm] = useState({
    eventType: "",
    date: "",
    slot: "",
    size: "SQUARE_50",
    pieces: "100",
    venueMode: "BASE",
    address: "",
    city: "",
    name: "",
    phone: "",
    email: "",
    notes: ""
  });

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch("/api/event-settings", { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load event settings.");
        setSettings(data.settings);
        setPackages(data.packages || []);
      } catch (requestError) {
        if (requestError.name !== "AbortError") setError(requestError.message);
      } finally {
        setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, []);

  const dateChosen = Boolean(form.date);
  const blocked = form.date && (settings.blockedDates || []).includes(form.date);
  const selectedPackage = packages.find((item) => item.size === form.size);
  const tier = selectedPackage?.tiers?.find((item) => (
    Number(form.pieces) >= item.minPieces &&
    (item.maxPieces === null || Number(form.pieces) <= item.maxPieces)
  ));
  const rate = tier?.pricePerPiece || 0;
  const piecesTotal = Math.max(0, Number(form.pieces) || 0) * rate;
  const travel = form.venueMode === "BASE" ? settings.travelFee : 0;
  const outside = form.venueMode === "OUTSIDE";
  const total = piecesTotal + travel;
  const advance = outside ? 0 : Math.round(total * settings.advancePercent / 100);
  const balance = outside ? 0 : total - advance;
  const canPay = dateChosen && !blocked && Number(form.pieces) >= 100 && Boolean(form.slot) && Boolean(tier) && (outside || (Number(form.pieces) >= 100 && total >= 0));

  async function submitEvent(event) {
    event.preventDefault();
    setError("");
    try {
      const response = await fetch("/api/bookings/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          pieces: Number(form.pieces),
          date: form.date ? new Date(`${form.date}T12:00:00`).toISOString() : ""
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save the booking.");

      if (data.quoteRequired) {
        setSuccess({ ...data, outside: true, form });
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded) throw new Error("Payment checkout could not be loaded.");
      const checkout = new window.Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: "INR",
        order_id: data.razorpayOrderId,
        name: "HappyWrap",
        description: "Test event booking",
        prefill: { name: form.name, email: form.email, contact: form.phone },
        handler: async (payment) => {
          const verify = await fetch("/api/bookings/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payment)
          });
          const verified = await verify.json();
          if (!verify.ok) throw new Error(verified.error || "Verification failed.");
          setSuccess({ ...verified, outside: false, form });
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
    const message = `Hi HappyWrap! I have a ${success.outside ? "quote enquiry" : "test booking"}.\nBooking code: ${success.bookingCode}\nName: ${success.form.name}\nPhone: ${success.form.phone}\nEmail: ${success.form.email}\nDate: ${success.form.date}\nSlot: ${success.form.slot}\nPieces: ${success.form.pieces}`;
    return (
      <main className="event-page">
        <section className="booking-confirmation">
          <p className="eyebrow">{success.outside ? "Quote enquiry saved" : "Booking confirmed"}</p>
          <h1>{success.bookingCode}</h1>
          <p>{success.outside ? "Please WhatsApp HappyWrap for an outside-base-city quote." : "Test payment only — no money was charged."}</p>
          <a className="button button-primary" href={`https://wa.me/919787778647?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">WhatsApp HappyWrap</a>
        </section>
      </main>
    );
  }

  if (loading) return <main className="event-page"><p className="state-message" role="status">Loading event packages…</p></main>;
  if (error) return <main className="event-page"><p className="state-message form-error" role="alert">{error}</p></main>;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const minDate = today.toISOString().slice(0, 10);

  return (
    <main className="event-page">
      <nav className="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span>/</span><span>Events</span></nav>

      <section className="event-hero">
        <p className="eyebrow">HappyWrap at your celebration</p>
        <h1>Book Your Event</h1>
        <p>Choose a date, magnet size and package. Your event booking begins here.</p>
        <div className="event-contact-card">
          <a href="tel:+919787778647">Call +91 97877 78647</a>
          <a href="https://wa.me/919787778647" target="_blank" rel="noopener noreferrer">WhatsApp</a>
        </div>
      </section>

      <section className="event-packages" aria-labelledby="event-packages-title">
        <h2 id="event-packages-title">Event Packages</h2>
        {packages.length === 0 ? (
          <p className="state-message">Event packages are being prepared.</p>
        ) : (
          <div className="event-package-grid">
            {packages.map((item) => (
              <article key={item.id} className={form.size === item.size ? "active" : ""}>
                <div className="event-package-title">
                  <h3>{item.label || (item.size === "SQUARE_50" ? "Square Photo Magnet" : "Rectangle Photo Magnet")}</h3>
                  <button
                    type="button"
                    aria-label={`Choose ${item.label}`}
                    onClick={() => setForm({ ...form, size: item.size })}
                  >
                    {form.size === item.size ? "●" : "○"}
                  </button>
                </div>
                <p className="event-package-size">{item.size === "SQUARE_50" ? "2 × 2 inches" : "3.1 × 2.1 inches"}</p>
                {item.tiers.map((tierRow) => (
                  <div className="event-tier" key={tierRow.id}>
                    <span><strong>{tierRow.label}</strong><small>{tierRow.maxPieces ? `${tierRow.minPieces}–${tierRow.maxPieces} pcs` : `Above ${tierRow.minPieces - 1} pcs`}</small></span>
                    <strong>{formatPrice(tierRow.pricePerPiece)} / piece</strong>
                  </div>
                ))}
                <p>Extra piece on event day: {formatPrice(settings.extraPiecePrice)}</p>
              </article>
            ))}
          </div>
        )}
      </section>

      <form className="event-layout" onSubmit={submitEvent}>
        <div className="event-form-column">
          <section className="event-form-card">
            <h2><span>1</span> Date &amp; slot</h2>
            <label>Event type
              <select value={form.eventType} onChange={(event) => setForm({ ...form, eventType: event.target.value })} required>
                <option value="">Choose event type</option>
                {(settings.eventTypes || []).map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </label>
            <label>Event date
              <input
                type="date"
                min={minDate}
                value={form.date}
                onChange={(event) => setForm({ ...form, date: event.target.value, slot: "" })}
                required
              />
            </label>
            {blocked && <p className="form-error">This date is blocked.</p>}
            <div className="slot-buttons" aria-label="Event slot">
              {[
                ["MORNING", "Morning till Afternoon"],
                ["EVENING", "Evening till Night"],
                ["ENTIRE_DAY", "Entire Day"]
              ].map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  disabled={!dateChosen || blocked}
                  className={form.slot === value ? "active" : ""}
                  onClick={() => setForm({ ...form, slot: value })}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section className="event-form-card">
            <h2><span>2</span> Magnets</h2>
            <div className="event-size-choice">
              {packages.map((item) => (
                <button
                  type="button"
                  className={form.size === item.size ? "active" : ""}
                  key={item.id}
                  onClick={() => setForm({ ...form, size: item.size })}
                >
                  {item.label || (item.size === "SQUARE_50" ? "Square 2 × 2 in" : "Rectangle 2.5 × 3.5 in")}
                </button>
              ))}
            </div>
            <label>Number of pieces
              <input type="number" min="100" value={form.pieces} onChange={(event) => setForm({ ...form, pieces: event.target.value })} required />
            </label>
            {tier ? <p className="package-rate">Matching package: {tier.label} · {formatPrice(tier.pricePerPiece)} per piece</p> : Number(form.pieces) < 100 ? <p className="form-error">Event packages start at 100 pieces.</p> : <p className="form-error">No active price tier covers {form.pieces} pieces. Please contact HappyWrap to confirm pricing.</p>}
          </section>

          <section className="event-form-card">
            <h2><span>3</span> Venue</h2>
            <div className="venue-choice">
              <button type="button" className={form.venueMode === "BASE" ? "active" : ""} onClick={() => setForm({ ...form, venueMode: "BASE" })}>Within base city</button>
              <button type="button" className={form.venueMode === "OUTSIDE" ? "active" : ""} onClick={() => setForm({ ...form, venueMode: "OUTSIDE" })}>Outside base city</button>
            </div>
            {form.venueMode === "BASE" && settings.baseCity && <p>Base city: {settings.baseCity} · Flat travel fee {formatPrice(settings.travelFee)}</p>}
            {form.venueMode === "OUTSIDE" && <p>Outside the base city is quoted. No online payment is taken.</p>}
            <label>Venue address<input value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} required={form.venueMode === "BASE"} /></label>
            <label>City<input value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} required /></label>
          </section>

          <section className="event-form-card">
            <h2><span>4</span> Your details</h2>
            <label>Name<input value={form.name} autoComplete="name" onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
            <label>Mobile number<input inputMode="tel" pattern="[0-9]{10,15}" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} required /></label>
            <label>Email<input type="email" value={form.email} autoComplete="email" onChange={(event) => setForm({ ...form, email: event.target.value })} required /></label>
            <label>Optional notes<textarea maxLength="2000" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
          </section>
        </div>

        <aside className="event-summary">
          <h2>Estimated cost</h2>
          <div><span>Pieces × rate</span><strong>{formatPrice(piecesTotal)}</strong></div>
          <div><span>Travel</span><strong>{outside ? "Quoted" : formatPrice(travel)}</strong></div>
          <div><span>Total</span><strong>{outside ? "Quote" : formatPrice(total)}</strong></div>
          <div><span>Advance to pay now</span><strong>{outside ? "None" : formatPrice(advance)}</strong></div>
          <div><span>Balance</span><strong>{outside ? "Quote" : formatPrice(balance)}</strong></div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary" type="submit" disabled={!canPay}>
            {outside ? "Save enquiry & WhatsApp" : `Pay ₹${(advance / 100).toFixed(0)} & lock slot`}
          </button>
          <small>Test payment only. No real money is charged.</small>
          <div className="prefer-talk">
            <strong>Prefer to talk to us?</strong>
            <a href="tel:+919787778647">Call</a>
            <a href="https://wa.me/919787778647" target="_blank" rel="noopener noreferrer">WhatsApp</a>
          </div>
        </aside>
      </form>

      <section className="event-faq" aria-labelledby="event-faq-title">
        <h2 id="event-faq-title">Event FAQs</h2>
        <div className="faq-list">
          {(settings.faq?.length ? settings.faq : [
            { question: "What do you do at an event?", answer: "" },
            { question: "Which magnet sizes do you offer?", answer: "" },
            { question: "What is the minimum order?", answer: "" },
            { question: "Which slots can I book?", answer: "" },
            { question: "How do I lock my date?", answer: "" },
            { question: "Are there travel charges?", answer: "" },
            { question: "Can guests get extra magnets on the day?", answer: "" },
            { question: "How can I change my booking or ask a question?", answer: "" }
          ]).map((item, index) => (
            <article key={item.question}>
              <button type="button" aria-expanded={openFaq === index} onClick={() => setOpenFaq(openFaq === index ? null : index)}>
                <span>{item.question}</span><span aria-hidden="true">{openFaq === index ? "−" : "+"}</span>
              </button>
              {openFaq === index && <p>{item.answer || "Details can be added by the admin."}</p>}
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
