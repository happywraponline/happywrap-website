import { useState } from "react";

export default function EventsPage() {
  const [form, setForm] = useState({
    name: "",
    phone: "",
    eventType: "",
    date: "",
    city: "",
    expectedGuests: "",
    message: ""
  });
  const [enquiry, setEnquiry] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "EVENT",
          ...form,
          expectedGuests: Number(form.expectedGuests)
        })
      });
      const text = await response.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
      if (!response.ok) throw new Error(data.error || "Could not save the enquiry.");
      setEnquiry(data.enquiry);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  if (enquiry) {
    const details = enquiry.details;
    const message = `Hi HappyWrap! I would like to enquire about an event.\n\nName: ${details.name}\nPhone: ${details.phone}\nEvent type: ${details.eventType}\nDate: ${details.date}\nCity: ${details.city}\nExpected guests: ${details.expectedGuests}\nMessage: ${details.message || "-"}`;
    const whatsappUrl = `https://wa.me/919787778647?text=${encodeURIComponent(message)}`;
    return (
      <main className="booking-page">
        <section className="booking-confirmation">
          <p className="eyebrow">Enquiry saved</p>
          <h1>Let&apos;s talk about your event</h1>
          <p>Send the saved summary on WhatsApp. Your booking is not confirmed until HappyWrap replies.</p>
          <a className="button button-primary" href={whatsappUrl} target="_blank" rel="noopener noreferrer">Send enquiry on WhatsApp <span aria-hidden="true">↗</span></a>
        </section>
      </main>
    );
  }

  return (
    <main className="booking-page">
      <section className="booking-heading">
        <p className="eyebrow">Celebrate with HappyWrap</p>
        <h1>Book an event</h1>
      </section>
      <form className="booking-form" onSubmit={handleSubmit}>
        {error && <p className="form-error" role="alert">{error}</p>}
        <label>Name<input value={form.name} autoComplete="name" onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
        <label>Phone<input value={form.phone} inputMode="tel" pattern="[0-9]{10,15}" onChange={(event) => setForm({ ...form, phone: event.target.value })} required /></label>
        <label>Event type<input value={form.eventType} onChange={(event) => setForm({ ...form, eventType: event.target.value })} placeholder="Birthday, wedding, corporate…" required /></label>
        <label>Date<input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} required /></label>
        <label>City<input value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} required /></label>
        <label>Expected guests<input type="number" min="1" value={form.expectedGuests} onChange={(event) => setForm({ ...form, expectedGuests: event.target.value })} required /></label>
        <label>Message<textarea value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} /></label>
        <button className="button button-primary" type="submit" disabled={loading}>{loading ? "Saving…" : "Save enquiry"}</button>
      </form>
    </main>
  );
}
