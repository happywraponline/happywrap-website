import { useEffect, useState } from "react";
import { NavLink, Route, Routes, useNavigate } from "react-router-dom";

async function readJson(response) {
  const text = response.status === 204 ? "" : await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  if (!response.ok) throw new Error(body?.error || "Request failed.");
  return body;
}

function Login({ onLogin }) {
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    setError("");
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(form)
      });
      const data = await readJson(response);
      onLogin(data);
    } catch (requestError) {
      setError(requestError.message);
    }
  }
  return (
    <main className="admin-login-page">
      <form className="admin-login" onSubmit={submit}>
        <p className="eyebrow">HappyWrap Admin</p>
        <h1>Sign in</h1>
        {error && <p className="form-error" role="alert">{error}</p>}
        <label>Email<input type="email" autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required /></label>
        <label>Password<input type="password" autoComplete="current-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required /></label>
        <button className="button button-primary" type="submit">Sign in</button>
      </form>
    </main>
  );
}

export default function AdminPage() {
  const [user, setUser] = useState(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  async function api(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (options.body) headers.set("Content-Type", "application/json");
    if (csrfToken && !["GET", "HEAD"].includes(options.method || "GET")) {
      headers.set("X-CSRF-Token", csrfToken);
    }
    const response = await fetch(`/api${path}`, {
      ...options,
      headers,
      credentials: "include"
    });
    return readJson(response);
  }

  async function loadSession() {
    setLoading(true);
    try {
      const me = await api("/admin/me");
      setUser(me.user);
      const csrf = await api("/admin/csrf");
      setCsrfToken(csrf.csrfToken);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSession();
  }, []);

  async function handleLogin(data) {
    setUser(data.user);
    setCsrfToken(data.csrfToken);
  }

  async function logout() {
    try {
      await api("/admin/logout", { method: "POST" });
    } finally {
      setUser(null);
      setCsrfToken("");
      navigate("/admin");
    }
  }

  if (loading) return <main className="admin-login-page"><p role="status">Loading admin…</p></main>;
  if (!user) return <Login onLogin={handleLogin} />;

  const links = [
    ["Dashboard", "/admin"],
    ["Orders", "/admin/orders"],
    ["Products", "/admin/products"],
    ["Categories", "/admin/categories"],
    ["Magnet bundles", "/admin/bundles"],
    ["Workshops", "/admin/workshops"],
    ["Events", "/admin/events"],
    ["Enquiries", "/admin/enquiries"],
    ["Photos", "/admin/photos"]
  ];

  return (
    <main className="admin-shell">
      <aside className="admin-sidebar">
        <NavLink className="admin-brand" to="/admin">HappyWrap</NavLink>
        <nav aria-label="Admin navigation">
          {links.map(([label, path]) => (
            <NavLink key={path} to={path} end={path === "/admin"}>{label}</NavLink>
          ))}
        </nav>
        <button type="button" onClick={logout}>Sign out</button>
      </aside>
      <section className="admin-content">
        <Routes>
          <Route index element={<Dashboard api={api} />} />
          <Route path="orders" element={<Orders api={api} />} />
          <Route path="products" element={<Products api={api} />} />
          <Route path="categories" element={<Categories api={api} />} />
          <Route path="bundles" element={<Bundles api={api} />} />
          <Route path="workshops" element={<WorkshopsAdmin api={api} />} />
          <Route path="events" element={<EventsAdmin api={api} />} />
          <Route path="enquiries" element={<EnquiriesAdmin api={api} />} />
          <Route path="photos" element={<Photos api={api} />} />
        </Routes>
      </section>
    </main>
  );
}

function PageHeader({ title, description }) {
  return (
    <header className="admin-page-header">
      <div><p className="eyebrow">HappyWrap Admin</p><h1>{title}</h1></div>
      {description && <p>{description}</p>}
    </header>
  );
}

function Dashboard({ api }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api("/admin/dashboard").then(setData).catch((requestError) => setError(requestError.message));
  }, []);
  if (error) return <PageState error={error} />;
  if (!data) return <PageState loading />;
  return (
    <>
      <PageHeader title="Dashboard" />
      <div className="admin-stat-grid">
        <article><span>New orders</span><strong>{data.newOrders}</strong></article>
        <article><span>Paid orders</span><strong>{data.paidOrders}</strong></article>
        <article><span>New enquiries</span><strong>{data.newEnquiries}</strong></article>
        <article><span>Upcoming workshops</span><strong>{data.upcomingWorkshops}</strong></article>
        <article><span>Low stock</span><strong>{data.lowStock}</strong></article>
      </div>
      <section className="admin-table-card">
        <h2>Recent orders</h2>
        {data.recentOrders?.length ? data.recentOrders.map((order) => (
          <article key={order.id}><strong>{order.code}</strong><span>{order.name}</span><span>₹{(order.total / 100).toFixed(2)}</span></article>
        )) : <p>No recent orders.</p>}
      </section>
    </>
  );
}

function PageState({ loading, error }) {
  if (loading) return <p className="state-message" role="status">Loading…</p>;
  return <p className="form-error" role="alert">{error}</p>;
}

function Orders({ api }) {
  const [orders, setOrders] = useState([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [error, setError] = useState("");
  async function load(nextPage = page) {
    try {
      const params = new URLSearchParams({ page: String(nextPage), limit: "24" });
      if (search) params.set("search", search);
      const data = await api(`/admin/orders?${params.toString()}`);
      setOrders(data.orders);
      setPages(data.pages || 1);
    } catch (requestError) { setError(requestError.message); }
  }
  useEffect(() => { load(); }, []);
  async function status(orderId, status) {
    try {
      await api(`/admin/orders/${orderId}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      load();
    } catch (requestError) { setError(requestError.message); }
  }
  return (
    <>
      <PageHeader title="Orders" />
      {error && <p className="form-error" role="alert">{error}</p>}
      <form className="admin-inline-form" onSubmit={(event) => { event.preventDefault(); setPage(1); load(1); }}>
        <label>Search<input value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <button type="button" className="button button-primary" onClick={load}>Search</button>
      </form>
      <div className="admin-list">
        {orders.map((order) => (
          <article key={order.id}>
            <div><strong>{order.code}</strong><p>{order.name} · {order.phone}</p><p>₹{(order.total / 100).toFixed(2)} · {order.paymentStatus}</p></div>
            <label>Order status<select value={order.status} onChange={(event) => status(order.id, event.target.value)}>{["NEW","CONFIRMED","IN_PRODUCTION","SHIPPED","DELIVERED","CANCELLED"].map((item) => <option key={item}>{item}</option>)}</select></label>
          </article>
        ))}
      </div>
      {pages > 1 && <nav className="photo-pagination" aria-label="Order pages">
        <button type="button" disabled={page <= 1} onClick={() => { const next = page - 1; setPage(next); load(next); }}>Previous</button>
        <span>Page {page} of {pages}</span>
        <button type="button" disabled={page >= pages} onClick={() => { const next = page + 1; setPage(next); load(next); }}>Next</button>
      </nav>}
    </>
  );
}

function Categories({ api }) {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ name: "", sortOrder: "1", orderMode: "CART", active: true, showInHome: false, imagePublicId: "" });
  const [error, setError] = useState("");
  async function load() {
    try { setItems((await api("/admin/categories")).categories); } catch (requestError) { setError(requestError.message); }
  }
  useEffect(() => { load(); }, []);
  async function submit(event) {
    event.preventDefault();
    setError("");
    try {
      await api("/admin/categories", { method: "POST", body: JSON.stringify({
        name: form.name,
        sortOrder: Number(form.sortOrder),
        orderMode: form.orderMode,
        active: form.active,
        showInHome: form.showInHome,
        imagePublicId: form.imagePublicId
      }) });
      setForm({ name: "", sortOrder: "1", orderMode: "CART", active: true, showInHome: false, imagePublicId: "" });
      load();
    } catch (requestError) { setError(requestError.message); }
  }
  async function update(item, patch) {
    try { await api(`/admin/categories/${item.id}`, { method: "PATCH", body: JSON.stringify(patch) }); await load(); }
    catch (requestError) { setError(requestError.message); }
  }
  async function uploadCategoryImage(file) {
    if (!file) return;
    try {
      const signature = await api("/admin/upload/signature", { method: "POST", body: JSON.stringify({ folder: "happywrap/categories" }) });
      const formData = new FormData();
      formData.append("file", file);
      formData.append("timestamp", String(signature.timestamp));
      formData.append("api_key", signature.apiKey);
      formData.append("signature", signature.signature);
      formData.append("folder", signature.folder);
      const response = await fetch(`https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`, { method: "POST", body: formData });
      const upload = await response.json();
      if (!response.ok) throw new Error(upload.error?.message || "Category image upload failed.");
      setForm((current) => ({ ...current, imagePublicId: upload.public_id }));
    } catch (requestError) { setError(requestError.message); }
  }
  async function duplicate(item) {
    try { await api(`/admin/categories/${item.id}/duplicate`, { method: "POST" }); await load(); }
    catch (requestError) { setError(requestError.message); }
  }
  async function remove(item) {
    try { await api(`/admin/categories/${item.id}`, { method: "DELETE" }); await load(); }
    catch (requestError) { setError(requestError.message); }
  }
  return (
    <>
      <PageHeader title="Categories" />
      {error && <p className="form-error" role="alert">{error}</p>}
      <form className="admin-inline-form" onSubmit={submit}>
        <label>Name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
        <label>Order<input type="number" min="0" value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: event.target.value })} /></label>
        <label>Order mode<select value={form.orderMode} onChange={(event) => setForm({ ...form, orderMode: event.target.value })}><option value="CART">CART</option><option value="WHATSAPP">WHATSAPP</option></select></label>
        <label>Category image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => uploadCategoryImage(event.target.files?.[0])} /></label>
        <label className="check-label"><input type="checkbox" checked={form.showInHome} onChange={(event) => setForm({ ...form, showInHome: event.target.checked })} />Show on Home</label>
        <button className="button button-primary" type="submit">Add category</button>
      </form>
      <div className="admin-list">
        {items.map((item) => (
          <article key={item.id}>
            <div><strong>{item.name}</strong><p>{item.slug} · order {item.sortOrder} · {item.orderMode}</p></div>
            <label>Name<input aria-label={`Name for ${item.name}`} defaultValue={item.name} onBlur={(event) => { if (event.target.value.trim() && event.target.value.trim() !== item.name) update(item, { name: event.target.value.trim() }); }} /></label>
            <label>Order<input aria-label={`Order for ${item.name}`} type="number" min="0" defaultValue={item.sortOrder} onBlur={(event) => { const sortOrder = Number(event.target.value); if (sortOrder !== item.sortOrder) update(item, { sortOrder }); }} /></label>
            <label>Order mode<select value={item.orderMode} onChange={(event) => update(item, { orderMode: event.target.value })}><option value="CART">Cart</option><option value="WHATSAPP">WhatsApp enquiry</option></select></label>
            <label>Active<select value={String(item.active)} onChange={(event) => update(item, { active: event.target.value === "true" })}><option value="true">Active</option><option value="false">Hidden</option></select></label>
            <label>Home<select value={String(item.showInHome)} onChange={(event) => update(item, { showInHome: event.target.value === "true" })}><option value="true">Shown</option><option value="false">Hidden</option></select></label>
            <label>Replace image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              try {
                const signature = await api("/admin/upload/signature", { method: "POST", body: JSON.stringify({ folder: "happywrap/categories" }) });
                const formData = new FormData();
                formData.append("file", file); formData.append("timestamp", String(signature.timestamp)); formData.append("api_key", signature.apiKey); formData.append("signature", signature.signature); formData.append("folder", signature.folder);
                const response = await fetch(`https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`, { method: "POST", body: formData });
                const upload = await response.json();
                if (!response.ok) throw new Error(upload.error?.message || "Category image upload failed.");
                await update(item, { imagePublicId: upload.public_id });
              } catch (requestError) { setError(requestError.message); }
            }} /></label>
            <button type="button" onClick={() => duplicate(item)}>Duplicate</button>
            <button type="button" className="delete-button" onClick={() => remove(item)}>Delete</button>
          </article>
        ))}
      </div>
    </>
  );
}

function Products({ api }) {
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    name: "", categoryId: "", description: "", price: "", compareAtPrice: "", stockMode: "MADE_TO_ORDER",
    stock: "0", needsPhoto: false, magnetTheme: "", active: true
  });
  async function load() {
    try {
      const [products, categoryData] = await Promise.all([api("/admin/products"), api("/admin/categories")]);
      setItems(products.products);
      setCategories(categoryData.categories);
    } catch (requestError) { setError(requestError.message); }
  }
  useEffect(() => { load(); }, []);
  async function submit(event) {
    event.preventDefault();
    setError("");
    try {
      await api("/admin/products", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          price: Number(form.price) * 100,
          compareAtPrice: form.compareAtPrice === "" ? null : Number(form.compareAtPrice) * 100,
          stock: Number(form.stock),
          magnetTheme: form.magnetTheme || null
        })
      });
      setForm({ name: "", categoryId: "", description: "", price: "", compareAtPrice: "", stockMode: "MADE_TO_ORDER", stock: "0", needsPhoto: false, magnetTheme: "", active: true });
      load();
    } catch (requestError) { setError(requestError.message); }
  }
  async function hide(item) {
    try { await api(`/admin/products/${item.id}`, { method: "DELETE" }); load(); } catch (requestError) { setError(requestError.message); }
  }
  async function updateProduct(item, patch) {
    try { await api(`/admin/products/${item.id}`, { method: "PATCH", body: JSON.stringify(patch) }); await load(); }
    catch (requestError) { setError(requestError.message); }
  }
  async function duplicateProduct(item) {
    try { await api(`/admin/products/${item.id}/duplicate`, { method: "POST" }); await load(); }
    catch (requestError) { setError(requestError.message); }
  }
  async function uploadImage(productId, file) {
    if (!file) return;
    try {
      const signature = await api("/admin/upload/signature", { method: "POST", body: JSON.stringify({ folder: "happywrap/products" }) });
      const formData = new FormData();
      formData.append("file", file);
      formData.append("timestamp", String(signature.timestamp));
      formData.append("api_key", signature.apiKey);
      formData.append("signature", signature.signature);
      formData.append("folder", signature.folder);
      const uploadResponse = await fetch(`https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`, { method: "POST", body: formData });
      const upload = await uploadResponse.json();
      if (!uploadResponse.ok) throw new Error(upload.error?.message || "Upload failed.");
      await api(`/admin/products/${productId}/images`, { method: "POST", body: JSON.stringify({ publicId: upload.public_id, order: 0 }) });
      load();
    } catch (requestError) { setError(requestError.message); }
  }
  return (
    <>
      <PageHeader title="Products" />
      {error && <p className="form-error" role="alert">{error}</p>}
      <form className="admin-card admin-product-form" onSubmit={submit}>
        <label>Name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
        <label>Category<select value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })} required><option value="">Select category</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Description<textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
        <label>Price in INR<input type="number" min="0" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} required /></label>
        <label>Compare-at / MRP in INR<input type="number" min="0" value={form.compareAtPrice} onChange={(event) => setForm({ ...form, compareAtPrice: event.target.value })} /></label>
        <label>Availability<select value={form.stockMode} onChange={(event) => setForm({ ...form, stockMode: event.target.value })}><option value="MADE_TO_ORDER">Made to order</option><option value="IN_STOCK">In stock</option></select></label>
        <label>Stock<input type="number" min="0" value={form.stock} onChange={(event) => setForm({ ...form, stock: event.target.value })} /></label>
        <label>Magnet theme<select value={form.magnetTheme} onChange={(event) => setForm({ ...form, magnetTheme: event.target.value })}><option value="">None</option>{["RELIGION","CHARACTERS","QUOTE","OTHERS"].map((item) => <option key={item}>{item}</option>)}</select></label>
        <label className="check-label"><input type="checkbox" checked={form.needsPhoto} onChange={(event) => setForm({ ...form, needsPhoto: event.target.checked })} />Needs customer photo</label>
        <button className="button button-primary" type="submit">Add product</button>
      </form>
      <form className="admin-inline-form" onSubmit={(event) => { event.preventDefault(); setPage(1); }}>
        <label>Search products<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or category" /></label>
      </form>
      {(() => {
        const filtered = items.filter((item) =>
          `${item.name} ${item.category.name}`.toLowerCase().includes(search.toLowerCase())
        );
        const pageSize = 12;
        const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
        const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
        return (
          <>
      <div className="admin-list">
        {visible.map((item) => (
          <article key={item.id}>
            <div><strong>{item.name}</strong><p>{item.category.name} · ₹{(item.price / 100).toFixed(2)} · {item.active ? "Active" : "Hidden"}</p></div>
            <label>Name<input aria-label={`Name for ${item.name}`} defaultValue={item.name} onBlur={(event) => { const name = event.target.value.trim(); if (name && name !== item.name) updateProduct(item, { name }); }} /></label>
            <label>Price INR<input aria-label={`Price for ${item.name}`} type="number" min="0" defaultValue={(item.price / 100).toFixed(2)} onBlur={(event) => { const price = Math.round(Number(event.target.value) * 100); if (price !== item.price) updateProduct(item, { price }); }} /></label>
            <label>Discounted price INR<input aria-label={`Discounted price for ${item.name}`} type="number" min="0" defaultValue={item.compareAtPrice ? (item.compareAtPrice / 100).toFixed(2) : ""} onBlur={(event) => { const compareAtPrice = event.target.value === "" ? null : Math.round(Number(event.target.value) * 100); if (compareAtPrice !== item.compareAtPrice) updateProduct(item, { compareAtPrice }); }} /></label>
            <label>Active<select value={String(item.active)} onChange={(event) => updateProduct(item, { active: event.target.value === "true" })}><option value="true">Active</option><option value="false">Hidden</option></select></label>
            <label>Upload image<input type="file" accept="image/jpeg,image/png,image/heic,image/heif" onChange={(event) => uploadImage(item.id, event.target.files?.[0])} /></label>
            <button type="button" onClick={() => duplicateProduct(item)}>Duplicate</button>
            <button type="button" className="delete-button" onClick={() => hide(item)}>Hide/delete</button>
          </article>
        ))}
      </div>
      {pages > 1 && (
        <nav className="photo-pagination" aria-label="Product pages">
          <button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button>
          <span>Page {page} of {pages}</span>
          <button type="button" disabled={page >= pages} onClick={() => setPage((value) => Math.min(pages, value + 1))}>Next</button>
        </nav>
      )}
          </>
        );
      })()}
    </>
  );
}

function Bundles({ api }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ size: "SQUARE_50", pieces: "20", price: "0", shippingFee: "0", active: true, order: "0" });
  async function load() { try { setItems((await api("/admin/bundles")).bundles); } catch (requestError) { setError(requestError.message); } }
  useEffect(() => { load(); }, []);
  async function submit(event) {
    event.preventDefault();
    try {
      await api("/admin/bundles", { method: "POST", body: JSON.stringify({
        size: form.size,
        pieces: Number(form.pieces),
        price: Number(form.price) * 100,
        shippingFee: Number(form.shippingFee) * 100,
        active: form.active,
        order: Number(form.order)
      }) });
      load();
    } catch (requestError) { setError(requestError.message); }
  }
  async function update(item, patch) {
    try {
      await api(`/admin/bundles/${item.id}`, { method: "PATCH", body: JSON.stringify(patch) });
      await load();
    } catch (requestError) { setError(requestError.message); }
  }
  async function duplicate(item) {
    try {
      await api(`/admin/bundles/${item.id}/duplicate`, { method: "POST" });
      await load();
    } catch (requestError) { setError(requestError.message); }
  }
  async function remove(item) {
    try {
      await api(`/admin/bundles/${item.id}`, { method: "DELETE" });
      await load();
    } catch (requestError) { setError(requestError.message); }
  }
  return (
    <>
      <PageHeader title="Magnet bundles" />
      {error && <p className="form-error" role="alert">{error}</p>}
      <form className="admin-inline-form" onSubmit={submit}>
        <label>Size<select value={form.size} onChange={(event) => setForm({ ...form, size: event.target.value })}><option value="SQUARE_50">Square 50 × 50 mm</option><option value="RECTANGLE_63_89">Rectangle 63.5 × 89 mm</option></select></label>
        <label>Pieces<input type="number" min="1" max="100" value={form.pieces} onChange={(event) => setForm({ ...form, pieces: event.target.value })} /></label>
        <label>Price INR<input type="number" min="1" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} /></label>
        <label>Shipping INR<input type="number" min="0" value={form.shippingFee} onChange={(event) => setForm({ ...form, shippingFee: event.target.value })} /></label>
        <label>Active<select value={String(form.active)} onChange={(event) => setForm({ ...form, active: event.target.value === "true" })}><option value="false">Inactive</option><option value="true">Active</option></select></label>
        <button className="button button-primary" type="submit">Save bundle</button>
      </form>
      <div className="admin-list">
        {items.map((item) => (
          <article key={item.id}>
            <div><strong>{item.size === "SQUARE_50" ? "Square" : "Rectangle"} · {item.pieces} pieces</strong><p>₹{(item.price/100).toFixed(2)} · Shipping ₹{(item.shippingFee/100).toFixed(2)}</p></div>
            <label>Pieces<input aria-label={`Pieces for ${item.size} bundle`} type="number" min="1" max="100" defaultValue={item.pieces} onBlur={(event) => { const pieces = Number(event.target.value); if (pieces !== item.pieces) update(item, { pieces }); }} /></label>
            <label>Price INR<input aria-label={`Price for ${item.size} bundle`} type="number" min="0" defaultValue={(item.price / 100).toFixed(2)} onBlur={(event) => update(item, { price: Math.round(Number(event.target.value) * 100) })} /></label>
            <label>Shipping INR<input aria-label={`Shipping for ${item.size} bundle`} type="number" min="0" defaultValue={(item.shippingFee / 100).toFixed(2)} onBlur={(event) => update(item, { shippingFee: Math.round(Number(event.target.value) * 100) })} /></label>
            <label>Active<select value={String(item.active)} onChange={(event) => update(item, { active: event.target.value === "true" })}><option value="true">Active</option><option value="false">Inactive</option></select></label>
            <button type="button" onClick={() => duplicate(item)}>Duplicate</button>
            <button type="button" className="delete-button" onClick={() => remove(item)}>Delete</button>
          </article>
        ))}
      </div>
    </>
  );
}

function WorkshopsAdmin({ api }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ title: "", description: "", posterImage: "", posterPublicId: "", date: "", startTime: "", endTime: "", venue: "Online", seats: "10", price: "0", active: true });
  async function uploadPoster(file) {
    if (!file) return;
    try {
      const signature = await api("/admin/upload/signature", { method: "POST", body: JSON.stringify({ folder: "happywrap/workshops" }) });
      const formData = new FormData();
      formData.append("file", file);
      formData.append("timestamp", String(signature.timestamp));
      formData.append("api_key", signature.apiKey);
      formData.append("signature", signature.signature);
      formData.append("folder", signature.folder);
      const response = await fetch(`https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`, { method: "POST", body: formData });
      const upload = await response.json();
      if (!response.ok) throw new Error(upload.error?.message || "Upload failed.");
      setForm((current) => ({ ...current, posterPublicId: upload.public_id }));
    } catch (requestError) { setError(requestError.message); }
  }
  async function load() { try { setItems((await api("/admin/workshops")).workshops); } catch (requestError) { setError(requestError.message); } }
  useEffect(() => { load(); }, []);
  async function submit(event) {
    event.preventDefault();
    try {
      await api("/admin/workshops", { method: "POST", body: JSON.stringify({
        title: form.title,
        description: form.description,
        posterImage: form.posterImage,
        posterPublicId: form.posterPublicId,
        date: new Date(form.date).toISOString(),
        startTime: form.startTime,
        endTime: form.endTime,
        venue: form.venue,
        seats: Number(form.seats),
        price: Number(form.price) * 100,
        active: form.active
      }) });
      load();
    } catch (requestError) { setError(requestError.message); }
  }
  async function updateWorkshop(item, patch) {
    try { await api(`/admin/workshops/${item.id}`, { method: "PATCH", body: JSON.stringify(patch) }); await load(); }
    catch (requestError) { setError(requestError.message); }
  }
  async function duplicateWorkshop(item) {
    try { await api(`/admin/workshops/${item.id}/duplicate`, { method: "POST" }); await load(); }
    catch (requestError) { setError(requestError.message); }
  }
  async function deleteWorkshop(item) {
    try { await api(`/admin/workshops/${item.id}`, { method: "DELETE" }); await load(); }
    catch (requestError) { setError(requestError.message); }
  }
  return (
    <>
      <PageHeader title="Workshops" />
      {error && <p className="form-error" role="alert">{error}</p>}
      <form className="admin-card admin-product-form" onSubmit={submit}>
        <label>Title<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required /></label>
        <label>Description<textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
        <label>Workshop poster image<input type="file" accept="image/jpeg,image/png,image/heic,image/heif" onChange={(event) => uploadPoster(event.target.files?.[0])} /></label>
        <label>Date and time<input type="datetime-local" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} required /></label>
        <label>Start time<input value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} /></label>
        <label>End time<input value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} /></label>
        <label>Venue<input value={form.venue} onChange={(event) => setForm({ ...form, venue: event.target.value })} /></label>
        <label>Seats<input type="number" min="1" value={form.seats} onChange={(event) => setForm({ ...form, seats: event.target.value })} /></label>
        <label>Price INR<input type="number" min="0" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} /></label>
        <button className="button button-primary" type="submit">Add workshop</button>
      </form>
      <div className="admin-list">{items.map((item) => <article key={item.id}>
        <div><strong>{item.title || item.venue}</strong><p>{new Date(item.date).toLocaleString("en-IN")} · {item.seats} seats · ₹{(item.price/100).toFixed(2)}</p></div>
        <label>Title<input aria-label={`Title for ${item.title}`} defaultValue={item.title} onBlur={(event) => { const title = event.target.value.trim(); if (title && title !== item.title) updateWorkshop(item, { title }); }} /></label>
        <label>Price INR<input type="number" min="0" defaultValue={(item.price / 100).toFixed(2)} onBlur={(event) => { const price = Math.round(Number(event.target.value) * 100); if (price !== item.price) updateWorkshop(item, { price }); }} /></label>
        <label>Seats<input type="number" min="1" defaultValue={item.seats} onBlur={(event) => { const seats = Number(event.target.value); if (seats !== item.seats) updateWorkshop(item, { seats }); }} /></label>
        <label>Active<select value={String(item.active)} onChange={(event) => updateWorkshop(item, { active: event.target.value === "true" })}><option value="true">Active</option><option value="false">Hidden</option></select></label>
        <button type="button" onClick={() => duplicateWorkshop(item)}>Duplicate</button>
        <button type="button" className="delete-button" onClick={() => deleteWorkshop(item)}>Delete</button>
      </article>)}</div>
    </>
  );
}

function EventsAdmin({ api }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [settings, setSettings] = useState({
    advancePercent: "90",
    travelFee: "0",
    baseCity: "",
    extraPiecePrice: "0",
    eventTypes: "",
    blockedDates: ""
  });
  async function load() {
    try {
      const result = await api("/admin/events");
      setData(result);
      if (result.settings) setSettings({
        advancePercent: String(result.settings.advancePercent),
        travelFee: String((result.settings.travelFee || 0) / 100),
        baseCity: result.settings.baseCity || "",
        extraPiecePrice: String((result.settings.extraPiecePrice || 0) / 100),
        eventTypes: Array.isArray(result.settings.eventTypes) ? result.settings.eventTypes.join(", ") : "",
        blockedDates: Array.isArray(result.settings.blockedDates) ? result.settings.blockedDates.join(", ") : ""
      });
    } catch (requestError) { setError(requestError.message); }
  }
  useEffect(() => { load(); }, []);
  async function save(event) {
    event.preventDefault();
    try {
      await api("/admin/events", { method: "PATCH", body: JSON.stringify({
        advancePercent: Number(settings.advancePercent),
        travelFee: Number(settings.travelFee) * 100,
        baseCity: settings.baseCity,
        extraPiecePrice: Number(settings.extraPiecePrice) * 100,
        eventTypes: settings.eventTypes.split(",").map((item) => item.trim()).filter(Boolean),
        blockedDates: settings.blockedDates.split(",").map((item) => item.trim()).filter(Boolean)
      }) });
      load();
    } catch (requestError) { setError(requestError.message); }
  }
  return (
    <>
      <PageHeader title="Events" />
      {error && <p className="form-error" role="alert">{error}</p>}
      <form className="admin-card admin-product-form" onSubmit={save}>
        <label>Advance percentage<input type="number" min="0" max="100" value={settings.advancePercent} onChange={(event) => setSettings({ ...settings, advancePercent: event.target.value })} /></label>
        <label>Flat travel fee INR<input type="number" min="0" value={settings.travelFee} onChange={(event) => setSettings({ ...settings, travelFee: event.target.value })} /></label>
        <label>Base city<input value={settings.baseCity} onChange={(event) => setSettings({ ...settings, baseCity: event.target.value })} /></label>
        <label>Extra-piece price INR<input type="number" min="0" value={settings.extraPiecePrice} onChange={(event) => setSettings({ ...settings, extraPiecePrice: event.target.value })} /></label>
        <label>Event types (comma separated)<input value={settings.eventTypes} onChange={(event) => setSettings({ ...settings, eventTypes: event.target.value })} /></label>
        <label>Blocked dates (comma separated YYYY-MM-DD)<input value={settings.blockedDates} onChange={(event) => setSettings({ ...settings, blockedDates: event.target.value })} /></label>
        <button className="button button-primary" type="submit">Save event settings</button>
      </form>
      <section className="admin-table-card">
        <h2>Event bookings</h2>
        {data?.bookings?.length ? data.bookings.map((booking) => <article key={booking.id}><strong>{booking.code}</strong><span>{booking.customerName}</span><span>{booking.paymentStatus}</span></article>) : <p>No event bookings.</p>}
      </section>
    </>
  );
}

function EnquiriesAdmin({ api }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  async function load() { try { setItems((await api("/admin/enquiries")).enquiries); } catch (requestError) { setError(requestError.message); } }
  useEffect(() => { load(); }, []);
  async function update(item, patch) {
    try { await api(`/admin/enquiries/${item.id}`, { method: "PATCH", body: JSON.stringify(patch) }); load(); } catch (requestError) { setError(requestError.message); }
  }
  return (
    <>
      <PageHeader title="Enquiries" />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="admin-list">
        {items.map((item) => (
          <article key={item.id}>
            <div><strong>{item.type}</strong><p>{item.details?.name} · {item.details?.phone}</p></div>
            <label>Status<select value={item.status} onChange={(event) => update(item, { status: event.target.value, notes: item.notes })}><option value="NEW">NEW</option><option value="CONFIRMED">CONFIRMED</option><option value="CANCELLED">CANCELLED</option></select></label>
          </article>
        ))}
      </div>
    </>
  );
}

function Photos({ api }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [selectedPhoto, setSelectedPhoto] = useState(null);

  async function load(nextSearch = search, nextStatus = status, nextPage = page) {
    setError("");
    try {
      const params = new URLSearchParams({
        search: nextSearch,
        status: nextStatus,
        page: String(nextPage),
        limit: "24"
      });
      setData(await api(`/admin/photos?${params.toString()}`));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  useEffect(() => { load(search, status, page); }, [page]);

  async function submitSearch(event) {
    event.preventDefault();
    setPage(1);
    await load(search, status, 1);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      setError("");
    } catch {
      setError("Could not copy. Please copy the ID manually.");
    }
  }

  async function cleanup() {
    if (!window.confirm("Delete all expired customer photos now?")) return;
    try {
      await api("/admin/photos/expired/cleanup", { method: "POST" });
      await load(search, status, page);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <>
      <PageHeader title="Photos" />
      {error && <p className="form-error" role="alert">{error}</p>}
      {data ? (
        <>
          <div className="photo-stat-grid">
            <article><span>All uploads</span><strong>{data.total}</strong></article>
            <article><span>Linked</span><strong>{data.linkedCount}</strong></article>
            <article><span>Unlinked</span><strong>{data.unlinkedCount}</strong></article>
            <article><span>Active</span><strong>{data.activeCount}</strong></article>
            <article><span>Expired</span><strong>{data.expiredCount}</strong></article>
          </div>

          <form className="photo-search-bar" onSubmit={submitSearch}>
            <label>
              Search by photo ID or public ID
              <input
                value={search}
                placeholder="Upload ID, public ID, order code or phone"
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <label>
              Status
              <select value={status} onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
                load(search, event.target.value, 1);
              }}>
                <option value="all">All photos</option>
                <option value="linked">Linked to an order</option>
                <option value="unlinked">Unlinked</option>
                <option value="active">Active</option>
                <option value="expired">Expired</option>
              </select>
            </label>
            <button className="button button-primary" type="submit">Search</button>
            <button className="button photo-cleanup-button" type="button" onClick={cleanup}>Delete expired photos</button>
          </form>

          {data.photos.length === 0 ? (
            <p className="state-message">No photos match this search.</p>
          ) : (
            <div className="photo-library-grid">
              {data.photos.map((photo) => (
                <article className="photo-library-card" key={photo.id}>
                  <button
                    type="button"
                    className="photo-preview-button"
                    onClick={() => setSelectedPhoto(photo)}
                    aria-label={`View photo ${photo.id}`}
                  >
                    {photo.previewUrl
                      ? <img src={photo.previewUrl} alt={`Customer upload ${photo.id}`} />
                      : <span>No preview</span>}
                  </button>
                  <div className="photo-card-body">
                    <div className="photo-card-status">
                      <span className={`photo-status ${photo.status}`}>{photo.status}</span>
                      {photo.orderItem?.order?.code && <span>Order {photo.orderItem.order.code}</span>}
                    </div>
                    <label>
                      Upload ID
                      <span className="photo-id-row">
                        <code>{photo.id}</code>
                        <button type="button" onClick={() => copyText(photo.id)}>Copy</button>
                      </span>
                    </label>
                    <label>
                      Public ID
                      <span className="photo-id-row">
                        <code>{photo.publicId}</code>
                        <button type="button" onClick={() => copyText(photo.publicId)}>Copy</button>
                      </span>
                    </label>
                    {photo.orderItem?.order && (
                      <p className="photo-order-detail">
                        {photo.orderItem.order.code} · {photo.orderItem.order.name}
                      </p>
                    )}
                    <p className="photo-date">Uploaded {new Date(photo.createdAt).toLocaleString("en-IN")}</p>
                    {photo.deleteAfterAt && (
                      <p className="photo-date">Expires {new Date(photo.deleteAfterAt).toLocaleString("en-IN")}</p>
                    )}
                    <div className="photo-card-actions">
                      {photo.previewUrl && (
                        <button type="button" onClick={() => setSelectedPhoto(photo)}>View</button>
                      )}
                      {photo.downloadUrl && (
                        <a href={photo.downloadUrl} target="_blank" rel="noopener noreferrer">Download</a>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          {data.pages > 1 && (
            <nav className="photo-pagination" aria-label="Photo pages">
              <button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button>
              <span>Page {data.page} of {data.pages}</span>
              <button type="button" disabled={page >= data.pages} onClick={() => setPage((value) => Math.min(data.pages, value + 1))}>Next</button>
            </nav>
          )}
        </>
      ) : <p className="state-message" role="status">Loading photos…</p>}

      {selectedPhoto && (
        <dialog open className="photo-view-dialog" onCancel={(event) => { event.preventDefault(); setSelectedPhoto(null); }}>
          <button type="button" className="photo-dialog-close" onClick={() => setSelectedPhoto(null)} aria-label="Close photo">×</button>
          {selectedPhoto.previewUrl
            ? <img src={selectedPhoto.previewUrl} alt={`Customer upload ${selectedPhoto.id}`} />
            : <p>No preview available.</p>}
          <div>
            <code>{selectedPhoto.publicId}</code>
            {selectedPhoto.downloadUrl && <a className="button button-primary" href={selectedPhoto.downloadUrl} target="_blank" rel="noopener noreferrer">Download</a>}
          </div>
        </dialog>
      )}
    </>
  );
}
