import { useEffect, useState } from "react";
import { useAccount } from "../AccountContext";
import { supabase } from "../supabase";

export default function AccountPage() {
  const { session, signOut } = useAccount();
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  useEffect(() => {
    if (!session) return;
    async function load() {
      setLoadingOrders(true);
      try {
        const response = await fetch("/api/account/orders", {
          headers: { Authorization: `Bearer ${session.access_token}` }
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load orders.");
        setOrders(data.orders);
      } catch (requestError) {
        setError(requestError.message);
      } finally {
        setLoadingOrders(false);
      }
    }
    load();
  }, [session]);

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (!supabase) {
      setError("Supabase authentication is not configured.");
      return;
    }
    try {
      if (mode === "login") {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: form.email,
          password: form.password
        });
        if (authError) throw authError;
      } else {
        const { error: authError } = await supabase.auth.signUp({
          email: form.email,
          password: form.password,
          options: { data: { full_name: form.name } }
        });
        if (authError) throw authError;
      }
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function googleLogin() {
    if (!supabase) {
      setError("Supabase authentication is not configured.");
      return;
    }
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + "/account" }
    });
  }

  if (!session) {
    return (
      <main className="account-page">
        <section className="account-auth">
          <p className="eyebrow">HappyWrap account</p>
          <h1>{mode === "login" ? "Welcome back" : "Create account"}</h1>
          {error && <p className="form-error" role="alert">{error}</p>}
          <form onSubmit={submit}>
            {mode === "signup" && (
              <label>Name<input value={form.name} autoComplete="name" onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
            )}
            <label>Email<input type="email" value={form.email} autoComplete="email" onChange={(event) => setForm({ ...form, email: event.target.value })} required /></label>
            <label>Password<input type="password" minLength="6" value={form.password} autoComplete={mode === "login" ? "current-password" : "new-password"} onChange={(event) => setForm({ ...form, password: event.target.value })} required /></label>
            <button className="button button-primary" type="submit">{mode === "login" ? "Sign in" : "Create account"}</button>
          </form>
          <button className="google-button" type="button" onClick={googleLogin}>Continue with Google</button>
          <button className="text-link account-mode" type="button" onClick={() => setMode(mode === "login" ? "signup" : "login")}>
            {mode === "login" ? "Create an account" : "Already have an account? Sign in"}
          </button>
        </section>
      </main>
    );
  }

  const user = session.user;
  return (
    <main className="account-page">
      <section className="account-profile">
        <p className="eyebrow">My account</p>
        <h1>{user.user_metadata?.full_name || user.email}</h1>
        <p>{user.email}</p>
        <button className="text-link" type="button" onClick={signOut}>Sign out</button>
      </section>
      <section className="account-orders" aria-labelledby="account-orders-title">
        <h2 id="account-orders-title">My orders</h2>
        {loadingOrders ? <p role="status">Loading orders…</p> : orders.length === 0 ? <p>No orders yet.</p> : (
          <div className="account-order-list">
            {orders.map((order) => (
              <article key={order.id}>
                <div><strong>{order.code}</strong><p>{new Date(order.createdAt).toLocaleString("en-IN")}</p></div>
                <span>{order.paymentStatus}</span>
                <strong>₹{(order.total / 100).toFixed(2)}</strong>
                <p>{order.status}</p>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
