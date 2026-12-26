import { useEffect, useState } from "react";

export default function WorkshopsPage() {
  const [workshops, setWorkshops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ workshopId: "", name: "", phone: "", seats: "1", message: "" });
  const [enquiry, setEnquiry] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch("/api/workshops");
        const text = await response.text();
        let data = {};
        try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
        if (!response.ok) throw new Error(data.error || "Could not load workshops.");
        setWorkshops(data.workshops);
      } catch (requestError) {
        setError(requestError.message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "WORKSHOP",
          ...form,
          seats: Number(form.seats)
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save the enquiry.");
      setEnquiry(data.enquiry);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  if (enquiry) {
    const workshop = workshops.find((item) => item.id === enquiry.workshopId);
    const details = enquiry.details;
    const message = `Hi HappyWrap! I would like to book a workshop.\n\nWorkshop: ${workshop?.venue || enquiry.workshopId}\nName: ${details.name}\nPhone: ${details.phone}\nSeats: ${details.seats}\nMessage: ${details.message || "-"}`;
    const whatsappUrl = `https://wa.me/919787778647?text=${encodeURIComponent(message)}`;
    return (
      <main className="booking-page">
        <section className="booking-confirmation">
          <p className="eyebrow">Enquiry saved</p>
          <h1>Workshop request saved</h1>
          <p>Send the summary on WhatsApp. Seats are confirmed only after HappyWrap confirms it.</p>
          <a className="button button-primary" href={whatsappUrl} target="_blank" rel="noopener noreferrer">Send booking on WhatsApp <span aria-hidden="true">↗</span></a>
        </section>
      </main>
    );
  }

  return (
    <main className="booking-page">
      <section className="booking-heading">
        <p className="eyebrow">Learn and create</p>
        <h1>Upcoming workshops</h1>
      </section>
      {loading && <p className="state-message" role="status">Loading workshops…</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {!loading && !error && workshops.length === 0 && <p className="state-message">No upcoming workshops are listed yet.</p>}
      {!loading && workshops.length > 0 && (
        <div className="workshop-layout">
          <div className="workshop-list">
            {workshops.map((workshop) => (
              <article className={form.workshopId === workshop.id ? "active" : ""} key={workshop.id}>
                <button type="button" onClick={() => setForm({ ...form, workshopId: workshop.id })}>
                  <span>{new Date(workshop.date).toLocaleDateString("en-IN", { dateStyle: "medium" })}</span>
                  <h2>{workshop.venue}</h2>
                  <p>{workshop.seats} seats · ₹{(workshop.price / 100).toFixed(2)}</p>
                </button>
              </article>
            ))}
          </div>
          <form className="booking-form" onSubmit={handleSubmit}>
            <label>Name<input value={form.name} autoComplete="name" onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
            <label>Phone<input value={form.phone} inputMode="tel" pattern="[0-9]{10,15}" onChange={(event) => setForm({ ...form, phone: event.target.value })} required /></label>
            <label>Seats<input type="number" min="1" max="100" value={form.seats} onChange={(event) => setForm({ ...form, seats: event.target.value })} required /></label>
            <label>Message<textarea value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} /></label>
            <button className="button button-primary" type="submit" disabled={!form.workshopId || saving}>{saving ? "Saving…" : "Save workshop enquiry"}</button>
          </form>
        </div>
      )}
    </main>
  );
}
