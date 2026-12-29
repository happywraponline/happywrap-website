import { useEffect, useState } from "react";
import { NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight, CalendarDays, CalendarRange, Check, ChevronDown, CircleDollarSign,
  Command, ExternalLink, Eye, GripVertical, Image, Layers3, LayoutDashboard, LogOut,
  Mail, Menu, MessageSquareText, Package, Phone, Plus, RefreshCw, Search,
  ShoppingBag, Tags, X
} from "lucide-react";

const formatMoney = (paise) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 0
}).format((Number(paise) || 0) / 100);

function StatusBadge({ children, kind = "neutral" }) {
  return <span className={`admin-status-badge ${kind}`}>{children}</span>;
}

function EmptyState({ icon: Icon = Package, title, detail, action }) {
  return <div className="admin-empty-state"><span><Icon size={21} /></span><strong>{title}</strong><p>{detail}</p>{action}</div>;
}

function AdminPanel({ title, description, actions, className = "", children }) {
  return <section className={`admin-panel ${className}`}>
    {(title || actions) && <header className="admin-panel-heading"><div>{title && <h2>{title}</h2>}{description && <p>{description}</p>}</div>{actions}</header>}
    {children}
  </section>;
}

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
  const [navQuery, setNavQuery] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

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

  const groups = [
    { title: "WORKSPACE", links: [
      { label: "Dashboard", path: "/admin", icon: LayoutDashboard }
    ] },
    { title: "STORE MANAGEMENT", links: [
      { label: "Orders", path: "/admin/orders", icon: ShoppingBag },
      { label: "Products", path: "/admin/products", icon: Package },
      { label: "Categories", path: "/admin/categories", icon: Tags },
      { label: "Magnet bundles", path: "/admin/bundles", icon: Layers3 }
    ] },
    { title: "BOOKINGS & MEDIA", links: [
      { label: "Workshops", path: "/admin/workshops", icon: CalendarDays },
      { label: "Events", path: "/admin/events", icon: CalendarRange },
      { label: "Enquiries", path: "/admin/enquiries", icon: MessageSquareText },
      { label: "Photos", path: "/admin/photos", icon: Image }
    ] }
  ];
  const currentPage = groups.flatMap((group) => group.links).find((link) => (
    link.path === "/admin" ? location.pathname === "/admin" : location.pathname.startsWith(link.path)
  )) || groups[0].links[0];
  const query = navQuery.trim().toLowerCase();

  return (
    <main className={`admin-shell${mobileNavOpen ? " mobile-nav-open" : ""}`}>
      <aside className="admin-sidebar">
        <NavLink className="admin-brand" to="/admin" onClick={() => setMobileNavOpen(false)}>
          <span className="admin-brand-mark">H</span>
          <span>Happy<span>Wrap</span><small>ADMIN CONSOLE</small></span>
        </NavLink>
        <div className="admin-workspace-switcher">
          <span className="admin-workspace-avatar">HW</span>
          <span><strong>HappyWrap Store</strong><small>Workspace</small></span>
          <ChevronDown size={15} />
        </div>
        <nav aria-label="Admin navigation">
          {groups.map((group) => {
            const visible = group.links.filter((link) => link.label.toLowerCase().includes(query));
            if (!visible.length) return null;
            return <section className="admin-nav-group" key={group.title}>
              <p>{group.title}</p>
              {visible.map(({ label, path, icon: Icon }) => (
                <NavLink key={path} to={path} end={path === "/admin"} onClick={() => setMobileNavOpen(false)}>
                  <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
                  {label === "Orders" && <small className="admin-nav-badge">Manage</small>}
                </NavLink>
              ))}
            </section>;
          })}
        </nav>
        <div className="admin-sidebar-footer">
          <div className="admin-help-card"><span className="admin-help-icon"><Command size={16} /></span><strong>Need a hand?</strong><small>Manage your shop with confidence.</small></div>
          <div className="admin-sidebar-user">
            <span className="admin-user-avatar">{(user.name || user.email || "A").slice(0, 1).toUpperCase()}</span>
            <span><strong>{user.name || "Store admin"}</strong><small>Administrator</small></span>
            <button type="button" onClick={logout} aria-label="Sign out"><LogOut size={16} /></button>
          </div>
        </div>
      </aside>
      <div className="admin-main-column">
        <header className="admin-topbar">
          <div className="admin-topbar-page"><button type="button" className="admin-mobile-menu" aria-label={mobileNavOpen ? "Close navigation" : "Open navigation"} onClick={() => setMobileNavOpen((open) => !open)}>{mobileNavOpen ? <X size={20} /> : <Menu size={20} />}</button><span className="admin-topbar-mark"><currentPage.icon size={17} /></span><span>{currentPage.label}</span></div>
          <div className="admin-topbar-actions">
            <label className="admin-nav-search"><Search size={16} /><input value={navQuery} onChange={(event) => setNavQuery(event.target.value)} placeholder="Find a page..." aria-label="Filter admin navigation" /><kbd>⌘ K</kbd></label>
            <a className="admin-storefront-link" href="/" target="_blank" rel="noreferrer">View storefront <ExternalLink size={13} /></a>
            <span className="admin-topbar-divider" />
            <span className="admin-topbar-profile"><span className="admin-user-avatar">{(user.name || user.email || "A").slice(0, 1).toUpperCase()}</span><span><strong>{user.name || "Store admin"}</strong><small>Administrator</small></span><ChevronDown size={15} /></span>
          </div>
        </header>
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
      </div>
    </main>
  );
}

function PageHeader({ title, description, actions }) {
  return (
    <header className="admin-page-header">
      <div><p className="eyebrow">HappyWrap Admin</p><h1>{title}</h1></div>
      {description && <p>{description}</p>}
      {actions && <div className="admin-page-actions">{actions}</div>}
    </header>
  );
}

function Dashboard({ api }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  async function load() {
    setRefreshing(true);
    try { setData(await api("/admin/dashboard")); setError(""); }
    catch (requestError) { setError(requestError.message); }
    finally { setRefreshing(false); }
  }
  useEffect(() => { load(); }, []);
  if (error && !data) return <PageState error={error} />;
  if (!data) return <PageState loading />;
  return (
    <>
      <PageHeader title="Store overview" description="A clear view of orders, bookings and stock that need your attention." />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="admin-stat-grid admin-dashboard-stats">
        <article><span className="admin-stat-icon blue"><ShoppingBag size={17} /></span><small>Orders to review</small><strong>{data.newOrders}</strong><NavLink to="/admin/orders">Open orders <ArrowRight size={13} /></NavLink></article>
        <article><span className="admin-stat-icon green"><CircleDollarSign size={17} /></span><small>Paid orders</small><strong>{data.paidOrders}</strong><p>{formatMoney(data.paidRevenue)} collected</p></article>
        <article><span className="admin-stat-icon amber"><MessageSquareText size={17} /></span><small>New enquiries</small><strong>{data.newEnquiries}</strong><NavLink to="/admin/enquiries">Review enquiries <ArrowRight size={13} /></NavLink></article>
        <article><span className="admin-stat-icon violet"><CalendarDays size={17} /></span><small>Upcoming workshops</small><strong>{data.upcomingWorkshops}</strong><NavLink to="/admin/workshops">Manage workshops <ArrowRight size={13} /></NavLink></article>
        <article><span className="admin-stat-icon rose"><Package size={17} /></span><small>Low stock</small><strong>{data.lowStock}</strong><NavLink to="/admin/products">Review inventory <ArrowRight size={13} /></NavLink></article>
      </div>
      <div className="admin-dashboard-grid">
        <AdminPanel title="Recent orders" description="Latest customer purchases" actions={<NavLink className="admin-subtle-link" to="/admin/orders">View all <ArrowRight size={14} /></NavLink>} className="admin-recent-panel">
          {data.recentOrders?.length ? <div className="admin-table-wrap"><table className="admin-data-table"><thead><tr><th>Order</th><th>Customer</th><th>Payment</th><th>Total</th></tr></thead><tbody>{data.recentOrders.map((order) => <tr key={order.id}><td><NavLink className="admin-order-code" to="/admin/orders">{order.code}</NavLink><small>{new Date(order.createdAt).toLocaleDateString("en-IN")}</small></td><td>{order.name}</td><td><StatusBadge kind={order.paymentStatus === "PAID" ? "success" : order.paymentStatus === "FAILED" ? "danger" : "warning"}>{order.paymentStatus}</StatusBadge></td><td className="admin-table-money">{formatMoney(order.total)}</td></tr>)}</tbody></table></div> : <EmptyState icon={ShoppingBag} title="No orders yet" detail="New customer orders will appear here." />}
        </AdminPanel>
        <AdminPanel title="Inventory attention" description="In stock products with five or fewer units" actions={<NavLink className="admin-subtle-link" to="/admin/products">Inventory <ArrowRight size={14} /></NavLink>}>
          {data.lowStockProducts?.length ? <div className="admin-attention-list">{data.lowStockProducts.map((product) => <div key={product.id}><span className="admin-product-dot"><Package size={15} /></span><span><strong>{product.name}</strong><small>{product.category?.name || "Uncategorized"}</small></span><StatusBadge kind={product.stock === 0 ? "danger" : "warning"}>{product.stock === 0 ? "Out of stock" : `${product.stock} left`}</StatusBadge></div>)}</div> : <EmptyState icon={Check} title="Stock looks good" detail="No low stock products need attention." />}
        </AdminPanel>
      </div>
      <AdminPanel title="Quick actions" description="Get to common store tasks quickly" className="admin-quick-actions">
        <div className="admin-quick-action-grid">
          <NavLink to="/admin/products"><span><Plus size={17} /></span><strong>Add a product</strong><small>Create a new shop item</small><ArrowRight size={15} /></NavLink>
          <NavLink to="/admin/bundles"><span><Layers3 size={17} /></span><strong>Set up magnet bundles</strong><small>Choose size, pieces and price</small><ArrowRight size={15} /></NavLink>
          <NavLink to="/admin/workshops"><span><CalendarDays size={17} /></span><strong>Schedule a workshop</strong><small>Add the date, venue and poster</small><ArrowRight size={15} /></NavLink>
        </div>
      </AdminPanel>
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
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  async function load(nextPage = page, nextStatus = statusFilter, nextSearch = search) {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(nextPage), limit: "24" });
      if (nextSearch.trim()) params.set("search", nextSearch.trim());
      if (nextStatus !== "all") params.set("status", nextStatus);
      const data = await api(`/admin/orders?${params.toString()}`);
      setOrders(data.orders);
      setPages(data.pages || 1);
      setTotal(data.total || 0);
      setError("");
    } catch (requestError) { setError(requestError.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(1); }, []);
  async function updateStatus(order, nextStatus) {
    try {
      await api(`/admin/orders/${order.id}/status`, { method: "PATCH", body: JSON.stringify({ status: nextStatus }) });
      await load(page);
    } catch (requestError) { setError(requestError.message); }
  }
  return (
    <>
      <PageHeader title="Orders" description="Review purchases, payment state and fulfillment progress." />
      {error && <p className="form-error" role="alert">{error}</p>}
      <AdminPanel className="admin-orders-panel">
        <form className="admin-toolbar" onSubmit={(event) => { event.preventDefault(); setPage(1); load(1, statusFilter, search); }}>
          <label className="admin-search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search order ID or phone" aria-label="Search orders" /></label>
          <label className="admin-filter-field">Order status<select value={statusFilter} onChange={(event) => { const next = event.target.value; setStatusFilter(next); setPage(1); load(1, next, search); }}><option value="all">All statuses</option>{["NEW","CONFIRMED","IN_PRODUCTION","SHIPPED","DELIVERED","CANCELLED"].map((value) => <option key={value}>{value}</option>)}</select></label>
          <button type="submit" className="button button-primary">Search orders</button>
          <button type="button" className="admin-icon-button" aria-label="Refresh orders" onClick={() => load(page)}><RefreshCw size={15} /></button>
          <span className="admin-toolbar-count">{total} {total === 1 ? "order" : "orders"}</span>
        </form>
        {loading ? <div className="admin-loading-inline"><span className="admin-spinner" />Loading orders...</div> : orders.length ? <div className="admin-table-wrap"><table className="admin-data-table admin-orders-table"><thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Amount</th><th>Payment</th><th>Fulfillment</th><th /></tr></thead><tbody>{orders.map((order) => <tr key={order.id}>
          <td><strong className="admin-order-code">{order.code}</strong><small>{new Date(order.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</small></td>
          <td><strong>{order.name}</strong><small>{order.phone}</small></td>
          <td>{order.items?.reduce((sum, item) => sum + item.quantity, 0) || 0} items</td>
          <td className="admin-table-money">{formatMoney(order.total)}</td>
          <td><StatusBadge kind={order.paymentStatus === "PAID" ? "success" : order.paymentStatus === "FAILED" ? "danger" : order.paymentStatus === "CANCELLED" ? "neutral" : "warning"}>{order.paymentStatus}</StatusBadge></td>
          <td><select className="admin-status-select" aria-label={`Fulfillment for ${order.code}`} value={order.status} onChange={(event) => updateStatus(order, event.target.value)}>{["NEW","CONFIRMED","IN_PRODUCTION","SHIPPED","DELIVERED","CANCELLED"].map((value) => <option key={value}>{value}</option>)}</select></td>
          <td><button type="button" className="admin-icon-button" aria-label={`View ${order.code}`} onClick={() => setSelectedOrder(order)}><Eye size={15} /></button></td>
        </tr>)}</tbody></table></div> : <EmptyState icon={ShoppingBag} title="No matching orders" detail={search || statusFilter !== "all" ? "Try clearing your search or choosing another status." : "Orders will appear here when customers check out."} />}
        {pages > 1 && <nav className="admin-pagination" aria-label="Order pages"><span>Page {page} of {pages}</span><div><button type="button" disabled={page <= 1 || loading} onClick={() => { const next = page - 1; setPage(next); load(next); }}>Previous</button><button type="button" disabled={page >= pages || loading} onClick={() => { const next = page + 1; setPage(next); load(next); }}>Next</button></div></nav>}
      </AdminPanel>
      {selectedOrder && <dialog open className="admin-order-dialog" onCancel={(event) => { event.preventDefault(); setSelectedOrder(null); }}>
        <header><div><p className="eyebrow">Order details</p><h2>{selectedOrder.code}</h2></div><button type="button" className="admin-icon-button" onClick={() => setSelectedOrder(null)} aria-label="Close order details"><X size={18} /></button></header>
        <div className="admin-order-dialog-grid"><div><span>Customer</span><strong>{selectedOrder.name}</strong><small>{selectedOrder.phone}</small></div><div><span>Order date</span><strong>{new Date(selectedOrder.createdAt).toLocaleString("en-IN")}</strong></div><div><span>Payment</span><StatusBadge kind={selectedOrder.paymentStatus === "PAID" ? "success" : "warning"}>{selectedOrder.paymentStatus}</StatusBadge></div><div><span>Delivery address</span><strong>{selectedOrder.address}</strong><small>{selectedOrder.pincode}</small></div></div>
        <h3>Items</h3><div className="admin-order-items">{selectedOrder.items?.map((item) => <div key={item.id}><span><strong>{item.quantity} × {item.name}</strong><small>{item.options?.size || item.variantLabel || ""}</small></span><strong>{formatMoney(item.price * item.quantity)}</strong>{item.uploads?.map((upload) => upload.downloadUrl && <a key={upload.id} href={upload.downloadUrl} target="_blank" rel="noreferrer">Download photo <ExternalLink size={13} /></a>)}</div>)}</div>
        <footer><span>Total</span><strong>{formatMoney(selectedOrder.total)}</strong></footer>
      </dialog>}
    </>
  );
}
function Categories({ api }) {
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: "", sortOrder: "1", orderMode: "CART", active: true, showInHome: false, imagePublicId: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [draggedId, setDraggedId] = useState("");
  const [cloudName, setCloudName] = useState(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "");
  async function load() {
    try { const data = await api("/admin/categories"); setItems(data.categories); setCloudName(data.cloudName || import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || ""); }
    catch (requestError) { setError(requestError.message); }
  }
  useEffect(() => { load(); }, []);
  async function uploadImage(file, categoryId = null) {
    if (!file) return;
    setError("");
    try {
      const signature = await api("/admin/upload/signature", { method: "POST", body: JSON.stringify({ folder: "happywrap/categories" }) });
      const formData = new FormData();
      formData.append("file", file); formData.append("timestamp", String(signature.timestamp)); formData.append("api_key", signature.apiKey); formData.append("signature", signature.signature); formData.append("folder", signature.folder);
      const response = await fetch(`https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`, { method: "POST", body: formData });
      const upload = await response.json();
      if (!response.ok) throw new Error(upload.error?.message || "Category image upload failed.");
      if (categoryId) {
        await api(`/admin/categories/${categoryId}`, { method: "PATCH", body: JSON.stringify({ imagePublicId: upload.public_id }) });
        await load();
      } else setForm((current) => ({ ...current, imagePublicId: upload.public_id }));
      setNotice(categoryId ? "Category image updated." : "Image uploaded. Save the category to finish.");
    } catch (requestError) { setError(requestError.message); }
  }
  async function submit(event) {
    event.preventDefault(); setError(""); setNotice("");
    try {
      await api("/admin/categories", { method: "POST", body: JSON.stringify({ ...form, sortOrder: Number(form.sortOrder) }) });
      setForm({ name: "", sortOrder: String(items.length + 1), orderMode: "CART", active: true, showInHome: false, imagePublicId: "" });
      await load(); setShowCreate(false); setNotice("Category added.");
    } catch (requestError) { setError(requestError.message); }
  }
  async function update(item, patch) {
    setError(""); setNotice("");
    try { await api(`/admin/categories/${item.id}`, { method: "PATCH", body: JSON.stringify(patch) }); await load(); setNotice("Category updated."); }
    catch (requestError) { setError(requestError.message); }
  }
  async function reorder(fromId, toId) {
    if (!fromId || !toId || fromId === toId || search.trim()) return;
    const ordered = [...items].sort((left, right) => left.sortOrder - right.sortOrder || left.name.localeCompare(right.name));
    const fromIndex = ordered.findIndex((item) => item.id === fromId);
    const toIndex = ordered.findIndex((item) => item.id === toId);
    if (fromIndex < 0 || toIndex < 0) return;
    const [moved] = ordered.splice(fromIndex, 1);
    ordered.splice(toIndex, 0, moved);
    const updated = ordered.map((item, index) => ({ ...item, sortOrder: index + 1 }));
    setItems(updated);
    setError(""); setNotice("");
    try {
      await Promise.all(updated.map((item) => api(`/admin/categories/${item.id}`, {
        method: "PATCH", body: JSON.stringify({ sortOrder: item.sortOrder })
      })));
      setNotice("Category display order saved.");
    } catch (requestError) {
      setError(requestError.message);
      await load();
    }
  }
  async function duplicate(item) {
    try { await api(`/admin/categories/${item.id}/duplicate`, { method: "POST" }); await load(); setNotice(`${item.name} copied as a hidden draft.`); }
    catch (requestError) { setError(requestError.message); }
  }
  async function remove(item) {
    if (!window.confirm(`Remove “${item.name}” from the shop? Categories with products will be hidden instead.`)) return;
    try { await api(`/admin/categories/${item.id}`, { method: "DELETE" }); await load(); setNotice(`${item.name} removed or hidden.`); }
    catch (requestError) { setError(requestError.message); }
  }
  const visible = items.filter((item) => `${item.name} ${item.slug}`.toLowerCase().includes(search.toLowerCase()));
  const pageSize = 10;
  const pages = Math.max(1, Math.ceil(visible.length / pageSize));
  const pageItems = visible.slice((page - 1) * pageSize, page * pageSize);
  return (
    <>
      <PageHeader title="Categories" description="Organize the shop, set how customers order, and choose up to three homepage categories." actions={<button type="button" className="button button-primary admin-add-button" onClick={() => setShowCreate((open) => !open)}>{showCreate ? <X size={15} /> : <Plus size={15} />}{showCreate ? "Close form" : "Add category"}</button>} />
      {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="admin-notice" role="status"><Check size={14} />{notice}</p>}
      {showCreate && <AdminPanel title="New shop category" description="Choose the category name and how shoppers should order from it.">
        <form className="admin-form-grid" onSubmit={submit}>
          <label>Category name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="For example, Personalised gifts" required /></label>
          <label>Display order<input type="number" min="0" value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: event.target.value })} required /></label>
          <label>Order method<select value={form.orderMode} onChange={(event) => setForm({ ...form, orderMode: event.target.value })}><option value="CART">Add to cart</option><option value="WHATSAPP">WhatsApp enquiry</option></select></label>
          <label>Category artwork<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => uploadImage(event.target.files?.[0])} /><small>{form.imagePublicId ? "Artwork uploaded" : "Optional. JPG, PNG or WebP."}</small></label>
          <label className="admin-checkbox-field"><input type="checkbox" checked={form.showInHome} onChange={(event) => setForm({ ...form, showInHome: event.target.checked })} />Feature in the homepage category section</label>
          <label className="admin-checkbox-field"><input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} />Visible in the shop</label>
          <div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={() => setShowCreate(false)}>Cancel</button><button className="button button-primary" type="submit">Create category</button></div>
        </form>
      </AdminPanel>}
      <AdminPanel title="Shop categories" description={`${visible.length} ${visible.length === 1 ? "category" : "categories"} · drag rows to change shop order`} actions={<label className="admin-search-field admin-search-compact"><Search size={15} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search categories" aria-label="Search categories" /></label>}>
        {pageItems.length ? <div className="admin-table-wrap"><table className="admin-data-table admin-category-table"><thead><tr><th aria-label="Drag to reorder" /><th>Category</th><th>Order method</th><th>Shop visibility</th><th>Homepage</th><th>Order</th><th>Actions</th></tr></thead><tbody>{pageItems.map((item) => <tr key={item.id} draggable={!search.trim()} className={draggedId === item.id ? "is-dragging" : ""} onDragStart={(event) => { setDraggedId(item.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", item.id); }} onDragOver={(event) => { if (!search.trim()) event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); void reorder(event.dataTransfer.getData("text/plain") || draggedId, item.id); setDraggedId(""); }} onDragEnd={() => setDraggedId("")}>
          <td><span className={`admin-drag-handle${search.trim() ? " disabled" : ""}`} title={search.trim() ? "Clear search to reorder" : "Drag to change display order"}><GripVertical size={16} /></span></td>
          <td><span className="admin-record-cell">{item.imagePublicId && cloudName ? <img src={`https://res.cloudinary.com/${cloudName}/image/upload/f_auto,q_auto,w_180/${item.imagePublicId}`} alt="" /> : <span className="admin-record-placeholder"><Tags size={18} /></span>}<span><input className="admin-inline-edit" aria-label={`Category name: ${item.name}`} defaultValue={item.name} onBlur={(event) => { const name = event.target.value.trim(); if (name && name !== item.name) update(item, { name }); }} /><small>/shop/{item.slug}</small></span></span></td>
          <td><select className="admin-table-select" value={item.orderMode} onChange={(event) => update(item, { orderMode: event.target.value })}><option value="CART">Add to cart</option><option value="WHATSAPP">WhatsApp enquiry</option></select></td>
          <td><select className="admin-table-select" value={String(item.active)} onChange={(event) => update(item, { active: event.target.value === "true" })}><option value="true">Visible</option><option value="false">Hidden</option></select></td>
          <td><label className="admin-switch"><input type="checkbox" checked={item.showInHome} onChange={(event) => update(item, { showInHome: event.target.checked })} /><span />{item.showInHome ? "Featured" : "Not featured"}</label></td>
          <td><input className="admin-order-input" type="number" min="0" defaultValue={item.sortOrder} aria-label={`Display order for ${item.name}`} onBlur={(event) => { const sortOrder = Number(event.target.value); if (sortOrder !== item.sortOrder) update(item, { sortOrder }); }} /></td>
          <td><div className="admin-row-actions"><label className="admin-file-action" title="Replace category image"><Image size={14} /><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => uploadImage(event.target.files?.[0], item.id)} /></label><button type="button" className="admin-icon-button" onClick={() => duplicate(item)} aria-label={`Duplicate ${item.name}`} title="Duplicate"><Layers3 size={14} /></button><button type="button" className="admin-icon-button danger" onClick={() => remove(item)} aria-label={`Delete ${item.name}`} title="Delete"><X size={15} /></button></div></td>
        </tr>)}</tbody></table></div> : <EmptyState icon={Tags} title={search ? "No categories match" : "No categories yet"} detail={search ? "Try a different category name." : "Create a category to organize your shop products."} action={!search && <button type="button" className="admin-secondary-button" onClick={() => setShowCreate(true)}>Create first category</button>} />}
        {pages > 1 && <nav className="admin-pagination"><span>Page {page} of {pages}</span><div><button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><button type="button" disabled={page >= pages} onClick={() => setPage((value) => Math.min(pages, value + 1))}>Next</button></div></nav>}
      </AdminPanel>
    </>
  );
}
function Products({ api }) {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cloudName, setCloudName] = useState(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "");
  const [form, setForm] = useState({ name: "", categoryId: "", description: "", price: "", compareAtPrice: "", stockMode: "MADE_TO_ORDER", stock: "0", needsPhoto: false, magnetTheme: "", active: true });
  const pageSize = 12;
  async function load() {
    try {
      const [productData, categoryData] = await Promise.all([api("/admin/products"), api("/admin/categories")]);
      setItems(productData.products); setCategories(categoryData.categories);
      setCloudName(productData.cloudName || categoryData.cloudName || import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "");
    } catch (requestError) { setError(requestError.message); }
  }
  useEffect(() => { load(); }, []);
  async function submit(event) {
    event.preventDefault(); setError(""); setNotice("");
    try {
      await api("/admin/products", { method: "POST", body: JSON.stringify({ ...form, price: Math.round(Number(form.price) * 100), compareAtPrice: form.compareAtPrice === "" ? null : Math.round(Number(form.compareAtPrice) * 100), stock: Number(form.stock), magnetTheme: form.magnetTheme || null }) });
      setForm({ name: "", categoryId: "", description: "", price: "", compareAtPrice: "", stockMode: "MADE_TO_ORDER", stock: "0", needsPhoto: false, magnetTheme: "", active: true });
      await load(); setShowCreate(false); setNotice("Product created.");
    } catch (requestError) { setError(requestError.message); }
  }
  async function update(item, patch) {
    setError(""); setNotice("");
    try { await api(`/admin/products/${item.id}`, { method: "PATCH", body: JSON.stringify(patch) }); await load(); setNotice("Product updated."); }
    catch (requestError) { setError(requestError.message); }
  }
  async function duplicate(item) {
    try { await api(`/admin/products/${item.id}/duplicate`, { method: "POST" }); await load(); setNotice(`${item.name} copied as a hidden draft.`); }
    catch (requestError) { setError(requestError.message); }
  }
  async function remove(item) {
    if (!window.confirm(`Remove “${item.name}” from the shop? Products in existing orders will be hidden instead.`)) return;
    try { await api(`/admin/products/${item.id}`, { method: "DELETE" }); await load(); setNotice(`${item.name} removed or hidden.`); }
    catch (requestError) { setError(requestError.message); }
  }
  async function uploadImage(productId, file) {
    if (!file) return;
    setError(""); setNotice("");
    try {
      const signature = await api("/admin/upload/signature", { method: "POST", body: JSON.stringify({ folder: "happywrap/products" }) });
      const formData = new FormData();
      formData.append("file", file); formData.append("timestamp", String(signature.timestamp)); formData.append("api_key", signature.apiKey); formData.append("signature", signature.signature); formData.append("folder", signature.folder);
      const response = await fetch(`https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`, { method: "POST", body: formData });
      const upload = await response.json();
      if (!response.ok) throw new Error(upload.error?.message || "Product image upload failed.");
      await api(`/admin/products/${productId}/images`, { method: "POST", body: JSON.stringify({ publicId: upload.public_id, order: 0 }) });
      await load(); setNotice("Product image uploaded.");
    } catch (requestError) { setError(requestError.message); }
  }
  const filtered = items.filter((item) => `${item.name} ${item.category.name}`.toLowerCase().includes(search.trim().toLowerCase()));
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  return (
    <>
      <PageHeader title="Products" description="Manage shop listings, prices, discounts, inventory and product photos." actions={<button type="button" className="button button-primary admin-add-button" onClick={() => setShowCreate((open) => !open)}>{showCreate ? <X size={15} /> : <Plus size={15} />}{showCreate ? "Close form" : "Add product"}</button>} />
      {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="admin-notice" role="status"><Check size={14} />{notice}</p>}
      {showCreate && <AdminPanel title="New product" description="Add the customer facing details and starting price.">
        <form className="admin-form-grid" onSubmit={submit}>
          <label>Product name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="For example, Custom photo magnet" required /></label>
          <label>Shop category<select value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })} required><option value="">Choose category</option>{categories.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Price (INR)<input type="number" min="0" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} required /></label>
          <label>Original price (optional)<input type="number" min="0" step="0.01" value={form.compareAtPrice} onChange={(event) => setForm({ ...form, compareAtPrice: event.target.value })} /><small>Shown crossed out when higher than the selling price.</small></label>
          <label>Fulfillment<select value={form.stockMode} onChange={(event) => setForm({ ...form, stockMode: event.target.value })}><option value="MADE_TO_ORDER">Made to order</option><option value="IN_STOCK">Stock tracked</option></select></label>
          {form.stockMode === "IN_STOCK" && <label>Available stock<input type="number" min="0" value={form.stock} onChange={(event) => setForm({ ...form, stock: event.target.value })} /></label>}
          <label>Product description<textarea rows="3" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
          <label>Magnet theme<select value={form.magnetTheme} onChange={(event) => setForm({ ...form, magnetTheme: event.target.value })}><option value="">Not applicable</option>{["RELIGION","CHARACTERS","QUOTE","OTHERS"].map((item) => <option key={item} value={item}>{item[0] + item.slice(1).toLowerCase()}</option>)}</select></label>
          <label className="admin-checkbox-field"><input type="checkbox" checked={form.needsPhoto} onChange={(event) => setForm({ ...form, needsPhoto: event.target.checked })} />Ask customer for a photo</label>
          <div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={() => setShowCreate(false)}>Cancel</button><button className="button button-primary" type="submit">Create product</button></div>
        </form>
      </AdminPanel>}
      <AdminPanel title="Shop products" description={`${filtered.length} ${filtered.length === 1 ? "product" : "products"} · edit price and visibility inline`} actions={<label className="admin-search-field admin-search-compact"><Search size={15} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search products or categories" aria-label="Search products" /></label>}>
        {visible.length ? <div className="admin-table-wrap"><table className="admin-data-table admin-product-table"><thead><tr><th>Product</th><th>Selling price</th><th>Original price</th><th>Stock</th><th>Shop state</th><th>Actions</th></tr></thead><tbody>{visible.map((item) => <tr key={item.id}>
          <td><span className="admin-record-cell">{item.images?.[0]?.publicId && cloudName ? <img src={`https://res.cloudinary.com/${cloudName}/image/upload/f_auto,q_auto,w_180/${item.images[0].publicId}`} alt="" /> : <span className="admin-record-placeholder"><Package size={18} /></span>}<span><input className="admin-inline-edit" aria-label={`Product name: ${item.name}`} defaultValue={item.name} onBlur={(event) => { const name = event.target.value.trim(); if (name && name !== item.name) update(item, { name }); }} /><small>{item.category.name} · /product/{item.slug}</small></span></span></td>
          <td><label className="admin-money-edit"><span>INR</span><input type="number" min="0" step="0.01" defaultValue={(item.price / 100).toFixed(2)} aria-label={`Selling price for ${item.name}`} onBlur={(event) => { const price = Math.round(Number(event.target.value) * 100); if (price !== item.price) update(item, { price }); }} /></label></td>
          <td><label className="admin-money-edit"><span>INR</span><input type="number" min="0" step="0.01" placeholder="None" defaultValue={item.compareAtPrice ? (item.compareAtPrice / 100).toFixed(2) : ""} aria-label={`Original price for ${item.name}`} onBlur={(event) => { const compareAtPrice = event.target.value === "" ? null : Math.round(Number(event.target.value) * 100); if (compareAtPrice !== item.compareAtPrice) update(item, { compareAtPrice }); }} /></label></td>
          <td>{item.stockMode === "IN_STOCK" ? <span className={item.stock <= 5 ? "admin-stock-value low" : "admin-stock-value"}>{item.stock} units</span> : <StatusBadge>Made to order</StatusBadge>}</td>
          <td><select className="admin-table-select" value={String(item.active)} onChange={(event) => update(item, { active: event.target.value === "true" })}><option value="true">Published</option><option value="false">Hidden draft</option></select></td>
          <td><div className="admin-row-actions"><label className="admin-file-action" title="Upload product image"><Image size={14} /><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => uploadImage(item.id, event.target.files?.[0])} /></label><button type="button" className="admin-icon-button" onClick={() => duplicate(item)} aria-label={`Duplicate ${item.name}`} title="Duplicate"><Layers3 size={14} /></button><button type="button" className="admin-icon-button danger" onClick={() => remove(item)} aria-label={`Delete ${item.name}`} title="Delete"><X size={15} /></button></div></td>
        </tr>)}</tbody></table></div> : <EmptyState icon={Package} title={search ? "No products match" : "No products yet"} detail={search ? "Try a different product or category name." : "Add a product to start building the HappyWrap shop."} action={!search && <button type="button" className="admin-secondary-button" onClick={() => setShowCreate(true)}>Create first product</button>} />}
        {pages > 1 && <nav className="admin-pagination"><span>Page {page} of {pages}</span><div><button type="button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button><button type="button" disabled={page >= pages} onClick={() => setPage((current) => Math.min(pages, current + 1))}>Next</button></div></nav>}
      </AdminPanel>
    </>
  );
}
function Bundles({ api }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [sizeFilter, setSizeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [form, setForm] = useState({ size: "SQUARE_50", pieces: "20", price: "", shippingFee: "0", active: false, order: "0" });
  async function load() { try { setItems((await api("/admin/bundles")).bundles); } catch (requestError) { setError(requestError.message); } }
  useEffect(() => { load(); }, []);
  async function submit(event) {
    event.preventDefault(); setError(""); setNotice("");
    try {
      await api("/admin/bundles", { method: "POST", body: JSON.stringify({ size: form.size, pieces: Number(form.pieces), price: Math.round(Number(form.price || 0) * 100), shippingFee: Math.round(Number(form.shippingFee) * 100), active: form.active, order: Number(form.order) }) });
      await load(); setShowCreate(false); setNotice("Magnet bundle created.");
    } catch (requestError) { setError(requestError.message); }
  }
  async function update(item, patch) {
    setError(""); setNotice("");
    try { await api(`/admin/bundles/${item.id}`, { method: "PATCH", body: JSON.stringify(patch) }); await load(); setNotice("Bundle updated."); }
    catch (requestError) { setError(requestError.message); }
  }
  async function duplicate(item) {
    try { await api(`/admin/bundles/${item.id}/duplicate`, { method: "POST" }); await load(); setNotice("Bundle copied as an inactive draft. Update its piece count before publishing."); }
    catch (requestError) { setError(requestError.message); }
  }
  async function remove(item) {
    if (!window.confirm(`Delete the ${item.pieces}-piece ${item.size === "SQUARE_50" ? "square" : "rectangle"} bundle?`)) return;
    try { await api(`/admin/bundles/${item.id}`, { method: "DELETE" }); await load(); setNotice("Bundle deleted."); }
    catch (requestError) { setError(requestError.message); }
  }
  const filtered = items.filter((item) => (sizeFilter === "all" || item.size === sizeFilter) && `${item.pieces} ${item.size === "SQUARE_50" ? "square" : "rectangle"}`.toLowerCase().includes(search.trim().toLowerCase()));
  const pageSize = 12;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  return (
    <>
      <PageHeader title="Custom magnet bundles" description="These sizes, piece counts and prices appear in the customer photo magnet builder." actions={<button type="button" className="button button-primary admin-add-button" onClick={() => setShowCreate((open) => !open)}>{showCreate ? <X size={15} /> : <Plus size={15} />}{showCreate ? "Close form" : "Add bundle"}</button>} />
      {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="admin-notice" role="status"><Check size={14} />{notice}</p>}
      <div className="admin-info-banner"><Layers3 size={17} /><p><strong>What customers see</strong><span>Only active bundles with a price above INR 0 can be added to cart. Hidden bundles stay in this admin list for later.</span></p></div>
      {showCreate && <AdminPanel title="New magnet bundle" description="Set a unique size and piece count. Add a price before publishing it to the custom magnet page.">
        <form className="admin-form-grid" onSubmit={submit}>
          <label>Magnet shape<select value={form.size} onChange={(event) => setForm({ ...form, size: event.target.value })}><option value="SQUARE_50">Square · 50 × 50 mm</option><option value="RECTANGLE_63_89">Rectangle · 63.5 × 89 mm</option></select></label>
          <label>Pieces per bundle<input type="number" min="1" max="100" value={form.pieces} onChange={(event) => setForm({ ...form, pieces: event.target.value })} required /></label>
          <label>Bundle price (INR)<input type="number" min="1" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} required={form.active} /><small>Customers pay this once for the bundle.</small></label>
          <label>Shipping fee (INR)<input type="number" min="0" step="0.01" value={form.shippingFee} onChange={(event) => setForm({ ...form, shippingFee: event.target.value })} /></label>
          <label>Display order<input type="number" min="0" value={form.order} onChange={(event) => setForm({ ...form, order: event.target.value })} /></label>
          <label className="admin-checkbox-field"><input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} />Publish to customer custom magnet page</label>
          <div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={() => setShowCreate(false)}>Cancel</button><button type="submit" className="button button-primary">Create bundle</button></div>
        </form>
      </AdminPanel>}
      <AdminPanel title="Bundle options" description={`${filtered.length} matching · ${items.filter((item) => item.active && item.price > 0).length} available to customers`} actions={<div className="admin-panel-tools"><label className="admin-search-field admin-search-compact"><Search size={15} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search piece count" aria-label="Search bundles by piece count" /></label><label className="admin-filter-field"><span className="sr-only">Filter bundle shape</span><select value={sizeFilter} onChange={(event) => { setSizeFilter(event.target.value); setPage(1); }}><option value="all">All shapes</option><option value="SQUARE_50">Square</option><option value="RECTANGLE_63_89">Rectangle</option></select></label></div>}>
        {visible.length ? <div className="admin-table-wrap"><table className="admin-data-table admin-bundle-table"><thead><tr><th>Bundle</th><th>Price</th><th>Shipping</th><th>Storefront state</th><th>Order</th><th>Actions</th></tr></thead><tbody>{visible.map((item) => <tr key={item.id}>
          <td><span className={`admin-bundle-shape ${item.size === "SQUARE_50" ? "square" : "rectangle"}`} /><span className="admin-bundle-name"><strong>{item.size === "SQUARE_50" ? "Square" : "Rectangle"} · {item.pieces} pieces</strong><small>{item.size === "SQUARE_50" ? "50 × 50 mm" : "63.5 × 89 mm"}</small></span></td>
          <td><label className="admin-money-edit"><span>INR</span><input type="number" min="0" step="0.01" defaultValue={item.price ? (item.price / 100).toFixed(2) : ""} placeholder="Set price" aria-label={`Price for ${item.pieces}-piece bundle`} onBlur={(event) => { const price = Math.round(Number(event.target.value || 0) * 100); if (price !== item.price) update(item, { price }); }} /></label></td>
          <td><label className="admin-money-edit"><span>INR</span><input type="number" min="0" step="0.01" defaultValue={(item.shippingFee / 100).toFixed(2)} aria-label={`Shipping for ${item.pieces}-piece bundle`} onBlur={(event) => { const shippingFee = Math.round(Number(event.target.value || 0) * 100); if (shippingFee !== item.shippingFee) update(item, { shippingFee }); }} /></label></td>
          <td><select className="admin-table-select" value={String(item.active)} onChange={(event) => update(item, { active: event.target.value === "true" })}><option value="true" disabled={item.price <= 0}>Published</option><option value="false">Hidden draft</option></select>{item.active && item.price <= 0 && <small className="admin-inline-warning">Set a price before publishing</small>}</td>
          <td><input className="admin-order-input" type="number" min="0" defaultValue={item.order} aria-label={`Display order for ${item.pieces}-piece bundle`} onBlur={(event) => { const order = Number(event.target.value); if (order !== item.order) update(item, { order }); }} /></td>
          <td><div className="admin-row-actions"><button type="button" className="admin-icon-button" onClick={() => duplicate(item)} aria-label="Duplicate bundle" title="Duplicate"><Layers3 size={14} /></button><button type="button" className="admin-icon-button danger" onClick={() => remove(item)} aria-label="Delete bundle" title="Delete"><X size={15} /></button></div></td>
        </tr>)}</tbody></table></div> : <EmptyState icon={Layers3} title={search || sizeFilter !== "all" ? "No bundles match" : "No bundles created"} detail={search || sizeFilter !== "all" ? "Try another piece count or magnet shape." : "Create a bundle to make it available in the custom magnet flow."} action={!search && sizeFilter === "all" && <button type="button" className="admin-secondary-button" onClick={() => setShowCreate(true)}>Add a bundle</button>} />}
        {pages > 1 && <nav className="admin-pagination"><span>Page {page} of {pages}</span><div><button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><button type="button" disabled={page >= pages} onClick={() => setPage((value) => Math.min(pages, value + 1))}>Next</button></div></nav>}
      </AdminPanel>
    </>
  );
}
function WorkshopsAdmin({ api }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", posterPublicId: "", date: "", startTime: "", endTime: "", venue: "Online", seats: "10", price: "0", active: true });
  async function load() { try { setItems((await api("/admin/workshops")).workshops); } catch (requestError) { setError(requestError.message); } }
  useEffect(() => { load(); }, []);
  async function uploadPoster(file, workshopId = null) {
    if (!file) return;
    setError(""); setNotice("");
    try {
      const signature = await api("/admin/upload/signature", { method: "POST", body: JSON.stringify({ folder: "happywrap/workshops" }) });
      const formData = new FormData(); formData.append("file", file); formData.append("timestamp", String(signature.timestamp)); formData.append("api_key", signature.apiKey); formData.append("signature", signature.signature); formData.append("folder", signature.folder);
      const response = await fetch(`https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`, { method: "POST", body: formData });
      const upload = await response.json();
      if (!response.ok) throw new Error(upload.error?.message || "Workshop poster upload failed.");
      if (workshopId) { await api(`/admin/workshops/${workshopId}`, { method: "PATCH", body: JSON.stringify({ posterPublicId: upload.public_id, posterImage: "" }) }); await load(); }
      else setForm((current) => ({ ...current, posterPublicId: upload.public_id }));
      setNotice(workshopId ? "Workshop poster updated." : "Poster uploaded. Save the workshop to finish.");
    } catch (requestError) { setError(requestError.message); }
  }
  async function submit(event) {
    event.preventDefault(); setError(""); setNotice("");
    try {
      await api("/admin/workshops", { method: "POST", body: JSON.stringify({ title: form.title, description: form.description, posterPublicId: form.posterPublicId, date: new Date(form.date).toISOString(), startTime: form.startTime, endTime: form.endTime, venue: form.venue, seats: Number(form.seats), price: Math.round(Number(form.price) * 100), active: form.active }) });
      setForm({ title: "", description: "", posterPublicId: "", date: "", startTime: "", endTime: "", venue: "Online", seats: "10", price: "0", active: true }); await load(); setShowCreate(false); setNotice("Workshop added.");
    } catch (requestError) { setError(requestError.message); }
  }
  async function update(item, patch) {
    setError(""); setNotice("");
    try { await api(`/admin/workshops/${item.id}`, { method: "PATCH", body: JSON.stringify(patch) }); await load(); setNotice("Workshop updated."); }
    catch (requestError) { setError(requestError.message); }
  }
  async function duplicate(item) {
    try { await api(`/admin/workshops/${item.id}/duplicate`, { method: "POST" }); await load(); setNotice("Workshop copied as an inactive draft."); }
    catch (requestError) { setError(requestError.message); }
  }
  async function remove(item) {
    if (!window.confirm(`Remove “${item.title || "this workshop"}”? Workshops with bookings will be hidden instead.`)) return;
    try { await api(`/admin/workshops/${item.id}`, { method: "DELETE" }); await load(); setNotice("Workshop removed or hidden."); }
    catch (requestError) { setError(requestError.message); }
  }
  const filtered = items.filter((item) => `${item.title} ${item.venue}`.toLowerCase().includes(search.trim().toLowerCase()));
  const pageSize = 10;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  return (
    <>
      <PageHeader title="Workshops" description="Schedule in-person and online sessions, manage seats and update posters." actions={<button type="button" className="button button-primary admin-add-button" onClick={() => setShowCreate((open) => !open)}>{showCreate ? <X size={15} /> : <Plus size={15} />}{showCreate ? "Close form" : "Add workshop"}</button>} />
      {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="admin-notice" role="status"><Check size={14} />{notice}</p>}
      {showCreate && <AdminPanel title="Schedule a workshop" description="Add the session details customers need before booking a seat.">
        <form className="admin-form-grid" onSubmit={submit}>
          <label>Workshop title<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required /></label>
          <label>Venue<input value={form.venue} onChange={(event) => setForm({ ...form, venue: event.target.value })} required /></label>
          <label>Date<input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} required /></label>
          <label>Start time<input type="time" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} /></label>
          <label>End time<input type="time" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} /></label>
          <label>Available seats<input type="number" min="1" value={form.seats} onChange={(event) => setForm({ ...form, seats: event.target.value })} required /></label>
          <label>Seat price (INR)<input type="number" min="0" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} required /></label>
          <label>Workshop poster<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => uploadPoster(event.target.files?.[0])} /><small>{form.posterPublicId ? "Poster ready" : "Optional. JPG, PNG or WebP."}</small></label>
          <label className="admin-form-span">Description<textarea rows="3" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
          <label className="admin-checkbox-field"><input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} />Publish for customer bookings</label>
          <div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={() => setShowCreate(false)}>Cancel</button><button type="submit" className="button button-primary">Create workshop</button></div>
        </form>
      </AdminPanel>}
      <AdminPanel title="Workshop schedule" description={`${filtered.length} ${filtered.length === 1 ? "session" : "sessions"} · dates are shown in local time`} actions={<label className="admin-search-field admin-search-compact"><Search size={15} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search title or venue" aria-label="Search workshops" /></label>}>
        {visible.length ? <div className="admin-table-wrap"><table className="admin-data-table admin-workshop-table"><thead><tr><th>Workshop</th><th>Date and time</th><th>Seats</th><th>Price</th><th>Bookings</th><th>Visibility</th><th>Actions</th></tr></thead><tbody>{visible.map((item) => <tr key={item.id}>
          <td><span className="admin-record-cell">{item.posterPublicId && cloudName ? <img src={`https://res.cloudinary.com/${cloudName}/image/upload/f_auto,q_auto,w_100/${item.posterPublicId}`} alt="" /> : <span className="admin-record-placeholder"><CalendarDays size={16} /></span>}<span><input className="admin-inline-edit" defaultValue={item.title} aria-label={`Workshop title: ${item.title}`} onBlur={(event) => { const title = event.target.value.trim(); if (title && title !== item.title) update(item, { title }); }} /><small>{item.venue}</small></span></span></td>
          <td><strong>{new Date(item.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</strong><small>{item.startTime || "Time TBC"}{item.endTime ? ` – ${item.endTime}` : ""}</small></td>
          <td><input className="admin-order-input" type="number" min="1" defaultValue={item.seats} aria-label={`Seats for ${item.title}`} onBlur={(event) => { const seats = Number(event.target.value); if (seats !== item.seats) update(item, { seats }); }} /></td>
          <td><label className="admin-money-edit"><span>INR</span><input type="number" min="0" step="0.01" defaultValue={(item.price / 100).toFixed(2)} aria-label={`Price for ${item.title}`} onBlur={(event) => { const price = Math.round(Number(event.target.value) * 100); if (price !== item.price) update(item, { price }); }} /></label></td>
          <td><StatusBadge kind="neutral">{item._count?.bookings ?? "—"} booked</StatusBadge></td>
          <td><select className="admin-table-select" value={String(item.active)} onChange={(event) => update(item, { active: event.target.value === "true" })}><option value="true">Published</option><option value="false">Hidden</option></select></td>
          <td><div className="admin-row-actions"><label className="admin-file-action" title="Replace workshop poster"><Image size={14} /><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => uploadPoster(event.target.files?.[0], item.id)} /></label><button type="button" className="admin-icon-button" onClick={() => duplicate(item)} aria-label={`Duplicate ${item.title}`} title="Duplicate"><Layers3 size={14} /></button><button type="button" className="admin-icon-button danger" onClick={() => remove(item)} aria-label={`Delete ${item.title}`} title="Delete"><X size={15} /></button></div></td>
        </tr>)}</tbody></table></div> : <EmptyState icon={CalendarDays} title={search ? "No workshops match" : "No workshops scheduled"} detail={search ? "Try a different title or venue." : "Schedule a workshop to start accepting bookings."} action={!search && <button type="button" className="admin-secondary-button" onClick={() => setShowCreate(true)}>Schedule workshop</button>} />}
        {pages > 1 && <nav className="admin-pagination"><span>Page {page} of {pages}</span><div><button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><button type="button" disabled={page >= pages} onClick={() => setPage((value) => Math.min(pages, value + 1))}>Next</button></div></nav>}
      </AdminPanel>
    </>
  );
}
function EventsAdmin({ api }) {
  const recommendedPackages = [
    { size: "SQUARE_50", label: "Square Fridge Magnet", active: true, order: 0, tiers: [
      { label: "Snap Mini", minPieces: 100, maxPieces: 100, pricePerPiece: 10000, active: true },
      { label: "Snap Classic", minPieces: 101, maxPieces: 250, pricePerPiece: 9500, active: true },
      { label: "Snap Grande", minPieces: 251, maxPieces: 500, pricePerPiece: 9000, active: true },
      { label: "Snap Signature", minPieces: 501, maxPieces: null, pricePerPiece: 8500, active: true }
    ] },
    { size: "RECTANGLE_63_89", label: "Rectangle Fridge Magnet", active: true, order: 1, tiers: [
      { label: "Snap Mini", minPieces: 100, maxPieces: 100, pricePerPiece: 13000, active: true },
      { label: "Snap Classic", minPieces: 101, maxPieces: 250, pricePerPiece: 12500, active: true },
      { label: "Snap Grande", minPieces: 251, maxPieces: 500, pricePerPiece: 12000, active: true },
      { label: "Snap Signature", minPieces: 501, maxPieces: null, pricePerPiece: 11000, active: true }
    ] }
  ];
  const [data, setData] = useState(null);
  const [packages, setPackages] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [bookingSearch, setBookingSearch] = useState("");
  const [bookingPage, setBookingPage] = useState(1);
  const [settings, setSettings] = useState({ advancePercent: "90", travelFee: "0", baseCity: "", extraPiecePrice: "0", eventTypes: "", blockedDates: "" });
  async function load() {
    setError("");
    try {
      const result = await api("/admin/events");
      setData(result);
      if (result.settings) setSettings({
        advancePercent: String(result.settings.advancePercent ?? 90),
        travelFee: String((result.settings.travelFee || 0) / 100),
        baseCity: result.settings.baseCity || "",
        extraPiecePrice: String((result.settings.extraPiecePrice || 0) / 100),
        eventTypes: Array.isArray(result.settings.eventTypes) ? result.settings.eventTypes.join(", ") : "",
        blockedDates: Array.isArray(result.settings.blockedDates) ? result.settings.blockedDates.join(", ") : ""
      });
      const currentPackages = result.settings?.packages || [];
      const configuredSizes = new Set(currentPackages.map((item) => item.size));
      const missingPackages = recommendedPackages.filter((item) => !configuredSizes.has(item.size));
      setPackages(currentPackages.length
        ? [...currentPackages.map((item) => ({
            ...item,
            tiers: item.tiers?.length ? item.tiers : JSON.parse(JSON.stringify(recommendedPackages.find((suggested) => suggested.size === item.size)?.tiers || []))
          })), ...JSON.parse(JSON.stringify(missingPackages))].sort((left, right) => left.order - right.order)
        : JSON.parse(JSON.stringify(recommendedPackages)));
    } catch (requestError) { setError(requestError.message); }
  }
  useEffect(() => { load(); }, []);
  function updatePackage(packageIndex, patch) {
    setPackages((current) => current.map((item, index) => index === packageIndex ? { ...item, ...patch } : item));
  }
  function updateTier(packageIndex, tierIndex, patch) {
    setPackages((current) => current.map((item, index) => index === packageIndex ? {
      ...item,
      tiers: item.tiers.map((tier, currentTier) => currentTier === tierIndex ? { ...tier, ...patch } : tier)
    } : item));
  }
  function addTier(packageIndex) {
    const item = packages[packageIndex];
    const previous = item.tiers.at(-1);
    const minPieces = previous.maxPieces === null ? previous.minPieces + 100 : previous.maxPieces + 1;
    const tiers = item.tiers.map((tier, index) => index === item.tiers.length - 1 && tier.maxPieces === null
      ? { ...tier, maxPieces: minPieces - 1 }
      : tier);
    updatePackage(packageIndex, { tiers: [...tiers, { label: "New tier", minPieces, maxPieces: null, pricePerPiece: previous.pricePerPiece, active: true }] });
  }
  function removeTier(packageIndex, tierIndex) {
    const item = packages[packageIndex];
    if (item.tiers.length <= 1) return;
    const tiers = item.tiers.map((tier) => ({ ...tier }));
    if (tierIndex === 0) tiers[1].minPieces = tiers[0].minPieces;
    else tiers[tierIndex - 1].maxPieces = tiers[tierIndex].maxPieces;
    tiers.splice(tierIndex, 1);
    updatePackage(packageIndex, { tiers });
  }
  async function save(event) {
    event.preventDefault(); setError(""); setNotice("");
    for (const item of packages) {
      const tiers = [...item.tiers].sort((left, right) => left.minPieces - right.minPieces);
      if (!tiers.length || tiers[0].minPieces !== 100 || tiers.at(-1).maxPieces !== null) {
        setError(`${item.label} needs to start at 100 pieces and end with an open-ended tier.`);
        return;
      }
      const liveTiers = item.active ? tiers.filter((tier) => tier.active) : [];
      if (item.active && (!liveTiers.length || liveTiers[0].minPieces !== 100 || liveTiers.at(-1).maxPieces !== null)) {
        setError(`${item.label} needs live prices covering every order quantity from 100 pieces upward.`);
        return;
      }
      for (let index = 0; index < tiers.length; index += 1) {
        const tier = tiers[index];
        if (tier.active && item.active && tier.pricePerPiece <= 0) {
          setError(`Add a price above ₹0 for the live ${tier.label} tier in ${item.label}.`);
          return;
        }
        if (index < tiers.length - 1 && (tier.maxPieces === null || tiers[index + 1].minPieces !== tier.maxPieces + 1)) {
          setError(`Fix the piece ranges in ${item.label}; ranges must be continuous with no gaps.`);
          return;
        }
      }
      for (let index = 0; index < liveTiers.length - 1; index += 1) {
        if (liveTiers[index].maxPieces === null || liveTiers[index + 1].minPieces !== liveTiers[index].maxPieces + 1) {
          setError(`The live tiers in ${item.label} need to cover every piece count without gaps.`);
          return;
        }
      }
    }
    const blockedDates = settings.blockedDates.split(",").map((item) => item.trim()).filter(Boolean);
    if (blockedDates.some((date) => !/^\d{4}-\d{2}-\d{2}$/.test(date))) {
      setError("Use YYYY-MM-DD for each blocked date, separated by commas.");
      return;
    }
    setSaving(true);
    try {
      await api("/admin/events", { method: "PATCH", body: JSON.stringify({
        advancePercent: Number(settings.advancePercent),
        travelFee: Math.round(Number(settings.travelFee) * 100),
        baseCity: settings.baseCity,
        extraPiecePrice: Math.round(Number(settings.extraPiecePrice) * 100),
        eventTypes: settings.eventTypes.split(",").map((item) => item.trim()).filter(Boolean),
        blockedDates,
        packages: packages.map((item, index) => ({
          size: item.size, label: item.label, active: item.active, order: index,
          tiers: item.tiers.map((tier) => ({ ...tier, pricePerPiece: Math.round(Number(tier.pricePerPiece) || 0) }))
        }))
      }) });
      await load(); setNotice("Event packages and booking settings saved.");
    } catch (requestError) { setError(requestError.message); }
    finally { setSaving(false); }
  }
  const bookings = data?.bookings || [];
  const matchingBookings = bookings.filter((booking) => {
    const detail = booking.details && typeof booking.details === "object" ? booking.details : {};
    return `${booking.code} ${booking.customerName} ${booking.phone} ${booking.email} ${detail.eventType || ""} ${detail.date || ""}`.toLowerCase().includes(bookingSearch.trim().toLowerCase());
  });
  const bookingPageSize = 10;
  const bookingPages = Math.max(1, Math.ceil(matchingBookings.length / bookingPageSize));
  const visibleBookings = matchingBookings.slice((bookingPage - 1) * bookingPageSize, bookingPage * bookingPageSize);
  const activeTiers = packages.reduce((count, item) => count + item.tiers.filter((tier) => item.active && tier.active).length, 0);
  const needsPackageSetup = recommendedPackages.some((suggested) => {
    const current = data?.settings?.packages?.find((item) => item.size === suggested.size);
    return !current || !current.tiers?.length;
  });
  return <>
    <PageHeader title="Events" description="Set the event magnet packages customers see, manage booking terms and review incoming bookings." actions={<button type="button" className="admin-secondary-button" onClick={load}><RefreshCw size={14} />Refresh</button>} />
    {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="admin-notice" role="status"><Check size={14} />{notice}</p>}
    {data ? <>
      <div className="admin-stat-grid admin-dashboard-stats admin-event-stats">
        <article><span className="admin-stat-icon blue"><Layers3 size={17} /></span><small>Event packages</small><strong>{packages.filter((item) => item.active).length}</strong><p>Square and rectangle options</p></article>
        <article><span className="admin-stat-icon green"><CircleDollarSign size={17} /></span><small>Live price tiers</small><strong>{activeTiers}</strong><p>Quantity ranges available to book</p></article>
        <article><span className="admin-stat-icon violet"><CalendarRange size={17} /></span><small>Recent event bookings</small><strong>{bookings.length}</strong><p>Latest bookings shown below</p></article>
      </div>
      {needsPackageSetup && <div className="admin-info-banner"><Layers3 size={16} /><span>One or more event package prices are missing. HappyWrap’s recommended square and rectangle tiers are filled in here. Save this setup to publish those quantity prices.</span></div>}
      <form onSubmit={save}>
        <AdminPanel title="Packages and piece pricing" description="Customer booking quantities start at 100 pieces. Make every range continuous so no quantity is left without a price." className="admin-event-packages">
          <div className="admin-event-package-grid">{packages.map((item, packageIndex) => <section className="admin-event-package" key={item.size}>
            <header><span className={`admin-bundle-shape ${item.size === "SQUARE_50" ? "square" : "rectangle"}`} /><div><input aria-label="Event package name" value={item.label} onChange={(event) => updatePackage(packageIndex, { label: event.target.value })} /><small>{item.size === "SQUARE_50" ? "50 × 50 mm" : "63.5 × 89 mm"}</small></div><label className="admin-switch"><input type="checkbox" checked={item.active} onChange={(event) => updatePackage(packageIndex, { active: event.target.checked })} /><span />{item.active ? "Live" : "Hidden"}</label></header>
            <div className="admin-table-wrap"><table className="admin-data-table admin-tier-table"><thead><tr><th>Tier</th><th>From</th><th>To</th><th>Price per piece</th><th>Live</th><th /></tr></thead><tbody>{item.tiers.map((tier, tierIndex) => <tr key={`${item.size}-${tierIndex}`}>
              <td><input className="admin-inline-edit" value={tier.label} aria-label="Tier name" onChange={(event) => updateTier(packageIndex, tierIndex, { label: event.target.value })} /></td>
              <td><input className="admin-order-input" type="number" min="100" value={tier.minPieces} aria-label="Tier minimum pieces" onChange={(event) => updateTier(packageIndex, tierIndex, { minPieces: Number(event.target.value) })} /></td>
              <td><input className="admin-order-input" type="number" min={tier.minPieces} value={tier.maxPieces ?? ""} placeholder="No limit" aria-label="Tier maximum pieces, blank for no limit" onChange={(event) => updateTier(packageIndex, tierIndex, { maxPieces: event.target.value === "" ? null : Number(event.target.value) })} /></td>
              <td><label className="admin-money-edit"><span>INR</span><input type="number" min="0" step="0.01" value={(tier.pricePerPiece / 100).toFixed(2)} aria-label="Tier price per piece" onChange={(event) => updateTier(packageIndex, tierIndex, { pricePerPiece: Math.round(Number(event.target.value || 0) * 100) })} /></label></td>
              <td><input type="checkbox" checked={tier.active} aria-label={`${tier.label} tier is live`} onChange={(event) => updateTier(packageIndex, tierIndex, { active: event.target.checked })} /></td>
              <td><button type="button" className="admin-icon-button danger" aria-label={`Remove ${tier.label} tier`} title="Remove tier" disabled={item.tiers.length <= 1} onClick={() => removeTier(packageIndex, tierIndex)}><X size={14} /></button></td>
            </tr>)}</tbody></table></div>
            <button type="button" className="admin-secondary-button admin-add-tier" onClick={() => addTier(packageIndex)}><Plus size={14} />Add price tier</button>
          </section>)}</div>
          <div className="admin-event-settings-grid">
            <label>Advance payment for base-city events (%)<input type="number" min="0" max="100" value={settings.advancePercent} onChange={(event) => setSettings({ ...settings, advancePercent: event.target.value })} /></label>
            <label>Base-city travel fee (INR)<input type="number" min="0" step="0.01" value={settings.travelFee} onChange={(event) => setSettings({ ...settings, travelFee: event.target.value })} /></label>
            <label>Base city<input value={settings.baseCity} onChange={(event) => setSettings({ ...settings, baseCity: event.target.value })} placeholder="City name" /></label>
            <label>Extra piece rate (INR)<input type="number" min="0" step="0.01" value={settings.extraPiecePrice} onChange={(event) => setSettings({ ...settings, extraPiecePrice: event.target.value })} /><small>Used for additional pieces on the event day.</small></label>
            <label>Event types<input value={settings.eventTypes} onChange={(event) => setSettings({ ...settings, eventTypes: event.target.value })} placeholder="Wedding, Birthday, Corporate" /><small>Separate options with commas. Leave blank to allow any type.</small></label>
            <label>Blocked dates<input value={settings.blockedDates} onChange={(event) => setSettings({ ...settings, blockedDates: event.target.value })} placeholder="2026-12-31, 2027-01-01" /><small>Use YYYY-MM-DD, separated by commas.</small></label>
          </div>
          <div className="admin-form-actions"><button className="button button-primary" type="submit" disabled={saving}>{saving ? "Saving..." : "Save event setup"}</button></div>
        </AdminPanel>
      </form>
      <AdminPanel title="Event bookings" description={`${matchingBookings.length} matching · latest 100 bookings loaded`} actions={<label className="admin-search-field admin-search-compact"><Search size={15} /><input value={bookingSearch} onChange={(event) => { setBookingSearch(event.target.value); setBookingPage(1); }} placeholder="Search customer or booking" aria-label="Search event bookings" /></label>}>
        {visibleBookings.length ? <div className="admin-table-wrap"><table className="admin-data-table admin-event-bookings"><thead><tr><th>Booking</th><th>Customer</th><th>Event</th><th>Package</th><th>Payment</th><th>Booking state</th><th>Total</th><th>Received</th></tr></thead><tbody>{visibleBookings.map((booking) => {
          const detail = booking.details && typeof booking.details === "object" ? booking.details : {};
          const sizeLabel = detail.size === "SQUARE_50" ? "Square" : detail.size === "RECTANGLE_63_89" ? "Rectangle" : "Quote request";
          return <tr key={booking.id}><td><strong className="admin-order-code">{booking.code}</strong><small>{new Date(booking.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}</small></td><td><strong>{booking.customerName}</strong><small>{booking.phone} · {booking.email}</small></td><td>{detail.eventType || "Event"}<small>{detail.date || "Date to confirm"} · {detail.slot?.replaceAll("_", " ") || ""}</small></td><td>{sizeLabel}<small>{detail.pieces ? `${detail.pieces} pieces` : "Quote required"}</small></td><td><StatusBadge kind={booking.paymentStatus === "PAID" ? "success" : booking.paymentStatus === "FAILED" ? "danger" : "warning"}>{booking.paymentStatus}</StatusBadge></td><td><StatusBadge kind={booking.bookingStatus === "CONFIRMED" ? "success" : "neutral"}>{booking.bookingStatus}</StatusBadge></td><td className="admin-table-money">{formatMoney(booking.total)}</td><td>{formatMoney(booking.advance)}</td></tr>;
        })}</tbody></table></div> : <EmptyState icon={CalendarRange} title={bookingSearch ? "No bookings match" : "No event bookings yet"} detail={bookingSearch ? "Try another customer name or booking code." : "Event quote requests and paid bookings will appear here."} />}
        {bookingPages > 1 && <nav className="admin-pagination"><span>Page {bookingPage} of {bookingPages}</span><div><button type="button" disabled={bookingPage <= 1} onClick={() => setBookingPage((value) => Math.max(1, value - 1))}>Previous</button><button type="button" disabled={bookingPage >= bookingPages} onClick={() => setBookingPage((value) => Math.min(bookingPages, value + 1))}>Next</button></div></nav>}
      </AdminPanel>
    </> : <PageState loading={!error} error={error} />}
  </>;
}

function EnquiriesAdmin({ api }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState("");
  async function load() {
    setError("");
    try { setItems((await api("/admin/enquiries")).enquiries || []); }
    catch (requestError) { setError(requestError.message); }
  }
  useEffect(() => { load(); }, []);
  async function update(item, patch) {
    setError(""); setNotice(""); setSaving(item.id);
    try {
      await api(`/admin/enquiries/${item.id}`, { method: "PATCH", body: JSON.stringify({ status: patch.status || item.status, notes: patch.notes ?? item.notes ?? "" }) });
      await load(); setNotice("Enquiry updated.");
    } catch (requestError) { setError(requestError.message); }
    finally { setSaving(""); }
  }
  const filtered = items.filter((item) => {
    if (filter !== "all" && item.status !== filter) return false;
    const detail = item.details || {};
    return `${item.type} ${detail.name || ""} ${detail.phone || ""} ${detail.eventType || ""} ${item.workshop?.title || ""}`.toLowerCase().includes(search.trim().toLowerCase());
  });
  const pageSize = 12;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const newCount = items.filter((item) => item.status === "NEW").length;
  return <>
    <PageHeader title="Enquiries" description="Follow up on event quote requests and workshop seat enquiries." actions={<button type="button" className="admin-secondary-button" onClick={load}><RefreshCw size={14} />Refresh</button>} />
    {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="admin-notice" role="status"><Check size={14} />{notice}</p>}
    <AdminPanel title="Customer enquiries" description={`${newCount} new · ${filtered.length} matching`} actions={<div className="admin-panel-tools"><label className="admin-search-field admin-search-compact"><Search size={15} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search customer or request" aria-label="Search enquiries" /></label><label className="admin-filter-field"><span className="sr-only">Filter enquiries by status</span><select value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1); }}><option value="all">All statuses</option><option value="NEW">New</option><option value="CONFIRMED">Confirmed</option><option value="CANCELLED">Cancelled</option></select></label></div>}>
      {visible.length ? <div className="admin-table-wrap"><table className="admin-data-table admin-enquiry-table"><thead><tr><th>Request</th><th>Customer</th><th>Details</th><th>Received</th><th>Notes for team</th><th>Status</th><th>Contact</th></tr></thead><tbody>{visible.map((item) => {
        const detail = item.details || {};
        const phone = String(detail.phone || "");
        const digits = phone.replace(/\D/g, "");
        return <tr key={item.id}><td><StatusBadge kind={item.type === "EVENT" ? "warning" : "neutral"}>{item.type === "EVENT" ? "Event quote" : "Workshop"}</StatusBadge><small>{item.workshop?.title || detail.eventType || "General request"}</small></td><td><strong>{detail.name || "Customer"}</strong><small>{phone || "No phone supplied"}</small></td><td>{item.type === "EVENT" ? `${detail.date || "Date to discuss"} · ${detail.city || "City not supplied"}` : `${item.seats || detail.seats || 1} ${Number(item.seats || detail.seats) === 1 ? "seat" : "seats"}`}<small>{detail.message || "No additional message"}</small></td><td>{new Date(item.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}<small>{new Date(item.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</small></td><td><textarea className="admin-enquiry-note" rows="2" defaultValue={item.notes || ""} placeholder="Add a follow-up note" aria-label={`Notes for enquiry from ${detail.name || "customer"}`} onBlur={(event) => { if (event.target.value !== (item.notes || "")) update(item, { notes: event.target.value }); }} /></td><td><select className="admin-table-select" value={item.status} disabled={saving === item.id} onChange={(event) => update(item, { status: event.target.value })}><option value="NEW">Needs follow-up</option><option value="CONFIRMED">Confirmed</option><option value="CANCELLED">Closed</option></select></td><td><div className="admin-row-actions">{digits && <a className="admin-icon-button" href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer" title={`Message ${detail.name || "customer"} on WhatsApp`} aria-label="Open WhatsApp"><Phone size={14} /></a>}{detail.email && <a className="admin-icon-button" href={`mailto:${detail.email}`} title={`Email ${detail.name || "customer"}`} aria-label="Email customer"><Mail size={14} /></a>}</div></td></tr>;
      })}</tbody></table></div> : <EmptyState icon={MessageSquareText} title={search || filter !== "all" ? "No enquiries match" : "No enquiries yet"} detail={search || filter !== "all" ? "Try another search or status filter." : "Customer requests from events and workshops will show up here."} />}
      {pages > 1 && <nav className="admin-pagination"><span>Page {page} of {pages}</span><div><button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><button type="button" disabled={page >= pages} onClick={() => setPage((value) => Math.min(pages, value + 1))}>Next</button></div></nav>}
    </AdminPanel>
  </>;
}
function Photos({ api }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  async function load(nextSearch = search, nextStatus = status, nextPage = page) {
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ search: nextSearch.trim(), status: nextStatus, page: String(nextPage), limit: "24" });
      setData(await api(`/admin/photos?${params.toString()}`));
    } catch (requestError) { setError(requestError.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(search, status, page); }, [page, status]);
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); setNotice("Photo ID copied."); setError(""); }
    catch { setError("Could not copy. Select and copy the ID manually."); }
  }
  async function cleanup() {
    if (!window.confirm("Permanently delete expired customer photos and their stored files?")) return;
    setError(""); setNotice("");
    try {
      const result = await api("/admin/photos/expired/cleanup", { method: "POST" });
      await load(search, status, page);
      setNotice(`${result.deleted} expired ${result.deleted === 1 ? "photo was" : "photos were"} removed.`);
    } catch (requestError) { setError(requestError.message); }
  }
  return <>
    <PageHeader title="Customer photos" description="Review uploaded images, see which orders use them, and keep temporary files tidy." actions={<button type="button" className="admin-secondary-button" onClick={() => load(search, status, page)}><RefreshCw size={14} />Refresh</button>} />
    {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="admin-notice" role="status"><Check size={14} />{notice}</p>}
    {data ? <>
      <div className="photo-stat-grid admin-photo-stats"><article><span>Matching uploads</span><strong>{data.total}</strong><small>Current search results</small></article><article><span>Linked to orders</span><strong>{data.linkedCount}</strong><small>Used for fulfillment</small></article><article><span>Unlinked</span><strong>{data.unlinkedCount}</strong><small>Not attached to an order</small></article><article><span>Active</span><strong>{data.activeCount}</strong><small>Still within retention</small></article><article><span>Expired</span><strong>{data.expiredCount}</strong><small>Ready for cleanup</small></article></div>
      <AdminPanel title="Photo library" description="Customer uploads are private and expire after the configured retention period." actions={<button type="button" className="admin-secondary-button admin-cleanup-button" onClick={cleanup} disabled={!data.expiredCount}><X size={14} />Clean up expired ({data.expiredCount})</button>}>
        <form className="admin-toolbar admin-photo-toolbar" onSubmit={(event) => { event.preventDefault(); setPage(1); load(search, status, 1); }}>
          <label className="admin-search-field"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Photo ID, order ID or phone" aria-label="Search customer photos" /></label>
          <label className="admin-filter-field">Photo status<select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="all">All uploads</option><option value="linked">Linked to an order</option><option value="unlinked">Unlinked</option><option value="active">Active</option><option value="expired">Expired</option></select></label>
          <button className="button button-primary" type="submit">Search photos</button><span className="admin-toolbar-count">{data.total} matching</span>
        </form>
        {loading ? <div className="admin-loading-inline"><span className="admin-spinner" />Loading photos...</div> : data.photos.length ? <div className="photo-library-grid admin-photo-library">{data.photos.map((photo) => <article className="photo-library-card" key={photo.id}>
          <button type="button" className="photo-preview-button" onClick={() => setSelectedPhoto(photo)} aria-label={`Open customer photo ${photo.id}`}>{photo.previewUrl ? <img src={photo.previewUrl} alt={`Customer upload ${photo.id}`} loading="lazy" /> : <span>Preview unavailable</span>}</button>
          <div className="photo-card-body"><div className="photo-card-status"><StatusBadge kind={photo.status === "linked" ? "success" : photo.status === "expired" ? "danger" : "neutral"}>{photo.status === "linked" ? "Order photo" : photo.status === "expired" ? "Expired" : "Unlinked"}</StatusBadge>{photo.orderItem?.order?.code && <span>{photo.orderItem.order.code}</span>}</div>
            <p className="photo-order-detail">{photo.orderItem?.order ? `${photo.orderItem.order.name} · ${photo.orderItem.name}` : "Not attached to an order"}</p>
            <p className="photo-date">Uploaded {new Date(photo.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}{photo.deleteAfterAt ? ` · Expires ${new Date(photo.deleteAfterAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}` : ""}</p>
            <div className="photo-card-actions"><button type="button" onClick={() => copyText(photo.id)}>Copy upload ID</button>{photo.downloadUrl && <a href={photo.downloadUrl} target="_blank" rel="noopener noreferrer">Download</a>}<button type="button" onClick={() => setSelectedPhoto(photo)}>View</button></div>
          </div>
        </article>)}</div> : <EmptyState icon={Image} title={search || status !== "all" ? "No photos match" : "No customer photos yet"} detail={search || status !== "all" ? "Try a different search or photo status." : "Uploaded customer photos will appear here."} />}
        {data.pages > 1 && <nav className="admin-pagination" aria-label="Customer photo pages"><span>Page {data.page} of {data.pages}</span><div><button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><button type="button" disabled={page >= data.pages || loading} onClick={() => setPage((value) => Math.min(data.pages, value + 1))}>Next</button></div></nav>}
      </AdminPanel>
    </> : <PageState loading={loading} error={error} />}
    {selectedPhoto && <dialog open className="photo-view-dialog admin-photo-dialog" onCancel={(event) => { event.preventDefault(); setSelectedPhoto(null); }}><button type="button" className="photo-dialog-close" onClick={() => setSelectedPhoto(null)} aria-label="Close photo">×</button>{selectedPhoto.previewUrl ? <img src={selectedPhoto.previewUrl} alt={`Customer upload ${selectedPhoto.id}`} /> : <p>No preview available.</p>}<div><span><small>Upload ID</small><code>{selectedPhoto.id}</code></span><span><small>Cloudinary public ID</small><code>{selectedPhoto.publicId}</code></span>{selectedPhoto.orderItem?.order && <p>Order {selectedPhoto.orderItem.order.code} · {selectedPhoto.orderItem.order.name}</p>}{selectedPhoto.downloadUrl && <a className="button button-primary" href={selectedPhoto.downloadUrl} target="_blank" rel="noopener noreferrer">Download original</a>}</div></dialog>}
  </>;
}
