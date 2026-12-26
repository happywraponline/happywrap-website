import { useEffect, useState } from "react";

const api = "/api";

async function readJson(response) {
  const text = response.status === 204 ? "" : await response.text();
  let body = null;
  if (text) {
    try { body = JSON.parse(text); } catch { body = null; }
  }
  if (!response.ok) throw new Error(body?.error || "Request failed.");
  return body;
}

export default function AdminPage() {
  const [user, setUser] = useState(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [enquiries, setEnquiries] = useState([]);
  const [workshops, setWorkshops] = useState([]);
  const [orderSearch, setOrderSearch] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [login, setLogin] = useState({ email: "", password: "" });
  const [category, setCategory] = useState({ name: "", slug: "" });
  const [product, setProduct] = useState({
    name: "",
    slug: "",
    description: "",
    price: "",
    stockMode: "MADE_TO_ORDER",
    stock: "0",
    needsPhoto: false,
    active: true,
    categoryId: ""
  });
  const [workshop, setWorkshop] = useState({
    date: "",
    venue: "",
    seats: "10",
    price: ""
  });

  async function apiRequest(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (options.body) headers.set("Content-Type", "application/json");
    if (csrfToken && !["GET", "HEAD"].includes(options.method || "GET")) {
      headers.set("X-CSRF-Token", csrfToken);
    }
    const response = await fetch(`${api}${path}`, {
      ...options,
      headers,
      credentials: "include"
    });
    return readJson(response);
  }

  async function loadAdminData() {
    setLoading(true);
    setError("");
    try {
      const me = await apiRequest("/admin/me");
      setUser(me.user);
      const csrf = await apiRequest("/admin/csrf");
      setCsrfToken(csrf.csrfToken);
      const [categoryData, productData] = await Promise.all([
        apiRequest("/admin/categories"),
        apiRequest("/admin/products")
      ]);
      setCategories(categoryData.categories);
      setProducts(productData.products);
      const orderData = await apiRequest("/admin/orders");
      setOrders(orderData.orders);
      const enquiryData = await apiRequest("/admin/enquiries");
      setEnquiries(enquiryData.enquiries);
      const workshopData = await apiRequest("/admin/workshops");
      setWorkshops(workshopData.workshops);
    } catch (requestError) {
      setUser(null);
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAdminData();
  }, []);

  async function handleLogin(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await apiRequest("/admin/login", {
        method: "POST",
        body: JSON.stringify(login)
      });
      setUser(result.user);
      setCsrfToken(result.csrfToken);
      await loadAdminData();
    } catch (requestError) {
      setError(requestError.message);
      setLoading(false);
    }
  }

  async function handleLogout() {
    try {
      await apiRequest("/admin/logout", { method: "POST" });
      setUser(null);
      setCsrfToken("");
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function submitCategory(event) {
    event.preventDefault();
    setError("");
    try {
      const result = await apiRequest("/admin/categories", {
        method: "POST",
        body: JSON.stringify(category)
      });
      setCategories((items) => [...items, result.category].sort((a, b) => a.name.localeCompare(b.name)));
      setCategory({ name: "", slug: "" });
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function submitProduct(event) {
    event.preventDefault();
    setError("");
    try {
      const result = await apiRequest("/admin/products", {
        method: "POST",
        body: JSON.stringify({
          ...product,
          price: Number(product.price) * 100,
          stock: Number(product.stock)
        })
      });
      setProducts((items) => [result.product, ...items]);
      setProduct({
        name: "",
        slug: "",
        description: "",
        price: "",
        stockMode: "MADE_TO_ORDER",
        stock: "0",
        needsPhoto: false,
        active: true,
        categoryId: ""
      });
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function deleteProduct(productId) {
    setError("");
    try {
      await apiRequest(`/admin/products/${productId}`, { method: "DELETE" });
      setProducts((items) => items.filter((item) => item.id !== productId));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function submitWorkshop(event) {
    event.preventDefault();
    setError("");
    try {
      const result = await apiRequest("/admin/workshops", {
        method: "POST",
        body: JSON.stringify({
          date: new Date(workshop.date).toISOString(),
          venue: workshop.venue,
          seats: Number(workshop.seats),
          price: Number(workshop.price) * 100,
          active: true
        })
      });
      setWorkshops((items) => [...items, result.workshop].sort((a, b) => new Date(a.date) - new Date(b.date)));
      setWorkshop({ date: "", venue: "", seats: "10", price: "" });
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function uploadImage(productId, file) {
    if (!file) return;
    setError("");
    try {
      const signature = await apiRequest("/admin/upload/signature", {
        method: "POST",
        body: JSON.stringify({ folder: "happywrap/products" })
      });
      const form = new FormData();
      form.append("file", file);
      form.append("timestamp", String(signature.timestamp));
      form.append("api_key", signature.apiKey);
      form.append("signature", signature.signature);
      form.append("folder", signature.folder);
      form.append("allowed_formats", signature.allowedFormats);
      form.append("max_file_size", signature.maxFileSize);

      const uploadResponse = await fetch(`https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`, {
        method: "POST",
        body: form
      });
      const upload = await uploadResponse.json();
      if (!uploadResponse.ok) throw new Error(upload.error?.message || "Image upload failed.");

      const image = await apiRequest(`/admin/products/${productId}/images`, {
        method: "POST",
        body: JSON.stringify({ publicId: upload.public_id, order: 0 })
      });
      setProducts((items) => items.map((item) => item.id === productId
        ? { ...item, images: [...item.images, image.image] }
        : item));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function searchOrders(event) {
    event.preventDefault();
    setError("");
    try {
      const data = await apiRequest(`/admin/orders${orderSearch ? `?search=${encodeURIComponent(orderSearch)}` : ""}`);
      setOrders(data.orders);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function updateOrderStatus(orderId, status) {
    setError("");
    try {
      const data = await apiRequest(`/admin/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status })
      });
      setOrders((items) => items.map((item) => item.id === orderId ? { ...item, ...data.order } : item));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function updateEnquiry(enquiryId, status, notes) {
    setError("");
    try {
      const data = await apiRequest(`/admin/enquiries/${enquiryId}`, {
        method: "PATCH",
        body: JSON.stringify({ status, notes })
      });
      setEnquiries((items) => items.map((item) => item.id === enquiryId ? { ...item, ...data.enquiry } : item));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function deleteExpiredPhotos() {
    if (!window.confirm("Delete all customer photos whose retention period has expired?")) return;
    setError("");
    try {
      const result = await apiRequest("/admin/photos/expired/cleanup", { method: "POST" });
      setError("");
      window.alert(`Expired photo cleanup complete. Deleted ${result.deleted} photo(s).`);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  if (loading) {
    return <main className="admin-page"><p role="status">Loading admin…</p></main>;
  }

  if (!user) {
    return (
      <main className="admin-page">
        <section className="admin-login" aria-labelledby="admin-login-title">
          <p className="eyebrow">HappyWrap Admin</p>
          <h1 id="admin-login-title">Sign in</h1>
          {error && <p className="form-error" role="alert">{error}</p>}
          <form onSubmit={handleLogin}>
            <label>Email<input type="email" autoComplete="email" value={login.email} onChange={(event) => setLogin({ ...login, email: event.target.value })} required /></label>
            <label>Password<input type="password" autoComplete="current-password" value={login.password} onChange={(event) => setLogin({ ...login, password: event.target.value })} required /></label>
            <button className="button button-primary" type="submit">Sign in</button>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main className="admin-page">
      <div className="admin-heading">
        <div><p className="eyebrow">HappyWrap Admin</p><h1>Products &amp; categories</h1></div>
        <div className="admin-heading-actions">
          <button className="text-link" type="button" onClick={deleteExpiredPhotos}>Delete expired photos</button>
          <button className="text-link" type="button" onClick={handleLogout}>Sign out</button>
        </div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}

      <section className="admin-grid">
        <form className="admin-card" onSubmit={submitCategory}>
          <h2>Add category</h2>
          <label>Name<input value={category.name} onChange={(event) => setCategory({ ...category, name: event.target.value })} required /></label>
          <label>Slug<input value={category.slug} onChange={(event) => setCategory({ ...category, slug: event.target.value.toLowerCase() })} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" required /></label>
          <button className="button button-primary" type="submit">Add category</button>
        </form>

        <form className="admin-card" onSubmit={submitProduct}>
          <h2>Add product</h2>
          <label>Category<select value={product.categoryId} onChange={(event) => setProduct({ ...product, categoryId: event.target.value })} required><option value="">Select category</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Name<input value={product.name} onChange={(event) => setProduct({ ...product, name: event.target.value })} required /></label>
          <label>Slug<input value={product.slug} onChange={(event) => setProduct({ ...product, slug: event.target.value.toLowerCase() })} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" required /></label>
          <label>Description<textarea value={product.description} onChange={(event) => setProduct({ ...product, description: event.target.value })} /></label>
          <label>Price in INR<input type="number" min="0" step="1" value={product.price} onChange={(event) => setProduct({ ...product, price: event.target.value })} required /></label>
          <label>Availability<select value={product.stockMode} onChange={(event) => setProduct({ ...product, stockMode: event.target.value })}><option value="MADE_TO_ORDER">Made to order</option><option value="IN_STOCK">In stock</option></select></label>
          <label>Stock<input type="number" min="0" value={product.stock} onChange={(event) => setProduct({ ...product, stock: event.target.value })} /></label>
          <label className="check-label"><input type="checkbox" checked={product.needsPhoto} onChange={(event) => setProduct({ ...product, needsPhoto: event.target.checked })} />Needs customer photo</label>
          <button className="button button-primary" type="submit">Add product</button>
        </form>
      </section>

      <section className="admin-card admin-workshops">
        <h2>Add workshop</h2>
        <form onSubmit={submitWorkshop}>
          <label>Date and time<input type="datetime-local" value={workshop.date} onChange={(event) => setWorkshop({ ...workshop, date: event.target.value })} required /></label>
          <label>Venue<input value={workshop.venue} onChange={(event) => setWorkshop({ ...workshop, venue: event.target.value })} required /></label>
          <label>Seats<input type="number" min="1" value={workshop.seats} onChange={(event) => setWorkshop({ ...workshop, seats: event.target.value })} required /></label>
          <label>Price in INR<input type="number" min="0" step="1" value={workshop.price} onChange={(event) => setWorkshop({ ...workshop, price: event.target.value })} required /></label>
          <button className="button button-primary" type="submit">Add workshop</button>
        </form>
        {workshops.length > 0 && (
          <div className="workshop-admin-list">
            {workshops.map((item) => (
              <article key={item.id}>
                <h3>{item.venue}</h3>
                <p>{new Date(item.date).toLocaleString("en-IN")} · {item.seats} seats · ₹{(item.price / 100).toFixed(2)}</p>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="admin-products" aria-labelledby="product-list-title">
        <h2 id="product-list-title">Products</h2>
        {products.length === 0 ? <p>No products yet.</p> : (
          <div className="product-admin-list">
            {products.map((item) => (
              <article key={item.id}>
                <div><h3>{item.name}</h3><p>{item.category.name} · ₹{(item.price / 100).toFixed(2)}</p></div>
                <label className="upload-label">Upload image<input type="file" accept="image/jpeg,image/png,image/heic,image/heif" onChange={(event) => uploadImage(item.id, event.target.files?.[0])} /></label>
                <button type="button" className="delete-button" onClick={() => deleteProduct(item.id)}>Delete</button>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="admin-orders" aria-labelledby="order-list-title">
        <div className="order-admin-heading">
          <h2 id="order-list-title">Orders</h2>
          <form onSubmit={searchOrders}>
            <label>Search by code or phone<input value={orderSearch} onChange={(event) => setOrderSearch(event.target.value)} /></label>
            <button className="button button-primary" type="submit">Search</button>
          </form>
        </div>
        {orders.length === 0 ? <p>No orders found.</p> : (
          <div className="order-admin-list">
            {orders.map((order) => (
              <article key={order.id}>
                <div>
                  <h3>{order.code}</h3>
                  <p>{order.name} · {order.phone}</p>
                  <p>{order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}</p>
                  <strong>₹{(order.total / 100).toFixed(2)}</strong>
                </div>
                <label>Status
                  <select value={order.status} onChange={(event) => updateOrderStatus(order.id, event.target.value)}>
                    <option value="NEW">New</option>
                    <option value="CONFIRMED">Confirmed</option>
                    <option value="IN_PRODUCTION">In production</option>
                    <option value="SHIPPED">Shipped</option>
                    <option value="DELIVERED">Delivered</option>
                    <option value="CANCELLED">Cancelled</option>
                  </select>
                </label>
                {order.items.flatMap((item) => item.uploads).map((upload) => (
                  upload.downloadUrl
                    ? <a key={upload.id} href={upload.downloadUrl} target="_blank" rel="noopener noreferrer">Download photo</a>
                    : null
                ))}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="admin-enquiries" aria-labelledby="enquiry-list-title">
        <h2 id="enquiry-list-title">Enquiries</h2>
        {enquiries.length === 0 ? <p>No enquiries yet.</p> : (
          <div className="enquiry-admin-list">
            {enquiries.map((enquiry) => (
              <article key={enquiry.id}>
                <div>
                  <h3>{enquiry.type === "WORKSHOP" ? "Workshop enquiry" : "Event enquiry"}</h3>
                  <p>{enquiry.details.name} · {enquiry.details.phone}</p>
                  {enquiry.type === "WORKSHOP" && <p>{enquiry.seats} seat(s) · {enquiry.workshop?.venue || "Workshop"}</p>}
                </div>
                <label>Notes<textarea defaultValue={enquiry.notes} onBlur={(event) => updateEnquiry(enquiry.id, enquiry.status, event.target.value)} /></label>
                <label>Status
                  <select value={enquiry.status} onChange={(event) => updateEnquiry(enquiry.id, event.target.value, enquiry.notes)}>
                    <option value="NEW">New</option>
                    <option value="CONFIRMED">Confirmed</option>
                    <option value="CANCELLED">Cancelled</option>
                  </select>
                </label>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
