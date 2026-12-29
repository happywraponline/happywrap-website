import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { useCart } from "./CartContext";
import AdminPage from "./pages/AdminPage";
import ShopPage, { ReadyMadePage } from "./pages/ShopPage";
import ProductPage from "./pages/ProductPage";
import CreatePage from "./pages/CreatePage";
import CartPage from "./pages/CartPage";
import CheckoutPage from "./pages/CheckoutPage";
import EventsPage from "./pages/EventsPage";
import WorkshopsPage from "./pages/WorkshopsPage";
import AccountPage from "./pages/AccountPage";
import { useAccount } from "./AccountContext";

function Header() {
  const [open, setOpen] = useState(false);
  const [bookingsOpen, setBookingsOpen] = useState(false);
  const bookingsRef = useRef(null);
  const location = useLocation();
  const { itemCount } = useCart();
  const { session } = useAccount();
  const bookingsActive = location.pathname === "/events" || location.pathname === "/workshops";

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === "Escape") {
        setBookingsOpen(false);
        setOpen(false);
      }
    };
    const closeOutside = (event) => {
      if (bookingsRef.current && !bookingsRef.current.contains(event.target)) {
        setBookingsOpen(false);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    document.addEventListener("pointerdown", closeOutside);
    return () => {
      window.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("pointerdown", closeOutside);
    };
  }, []);

  useEffect(() => {
    setOpen(false);
    setBookingsOpen(false);
  }, [location.pathname]);

  return (
    <header className="site-header">
      <NavLink className="brand" to="/" aria-label="HappyWrap home">
        <img src="/assets/happywrap-logo.webp" alt="HappyWrap" />
      </NavLink>
      <button
        className="menu-toggle"
        type="button"
        aria-expanded={open}
        aria-controls="primary-navigation"
        aria-label={open ? "Close navigation" : "Open navigation"}
        onClick={() => setOpen((value) => !value)}
      >
        <span aria-hidden="true">{open ? "×" : "☰"}</span>
      </button>
      <nav id="primary-navigation" className={open ? "nav open" : "nav"} aria-label="Primary navigation">
        <NavLink to="/" className="home-link" onClick={() => setOpen(false)}>Home</NavLink>
        <NavLink to="/shop" onClick={() => setOpen(false)}>Shop</NavLink>
        <NavLink to="/create" onClick={() => setOpen(false)}>Create</NavLink>
        <div className="bookings-menu" ref={bookingsRef}>
          <button
            type="button"
            className={bookingsOpen || bookingsActive ? "bookings-trigger active" : "bookings-trigger"}
            aria-expanded={bookingsOpen}
            aria-haspopup="true"
            onClick={() => setBookingsOpen((value) => !value)}
          >
            Bookings <span aria-hidden="true">⌄</span>
          </button>
          {bookingsOpen && (
            <div className="bookings-dropdown">
              <NavLink to="/events" onClick={() => setBookingsOpen(false)}>Event Booking</NavLink>
              <NavLink to="/workshops" onClick={() => setBookingsOpen(false)}>Workshop Booking</NavLink>
            </div>
          )}
        </div>
        <NavLink
          to="/cart"
          className="cart-link"
          aria-label={itemCount === 0 ? "Cart, 0 items" : `Cart, ${itemCount} items`}
          onClick={() => setOpen(false)}
        >
          <span>Cart</span>
          {itemCount > 0 && <b className="cart-badge" aria-hidden="true">{itemCount}</b>}
        </NavLink>
        <NavLink to="/account" className="account-link">{session ? "Account" : "Sign in"}</NavLink>
      </nav>
    </header>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <NavLink className="footer-brand" to="/" aria-label="HappyWrap home">
        <span>Happy</span>Wrap.
      </NavLink>
      <p>Personalised Gifts. Crafted Creatively.</p>
      <nav className="footer-links" aria-label="Footer navigation">
        <NavLink to="/shop">Shop</NavLink>
        <NavLink to="/create">Create</NavLink>
        <NavLink to="/events">Bookings</NavLink>
        <NavLink to="/cart">Cart</NavLink>
      </nav>
      <small>© {new Date().getFullYear()} HappyWrap.</small>
    </footer>
  );
}

function Home() {
  const [categories, setCategories] = useState([]);
  const [cloudName, setCloudName] = useState(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "");
  useEffect(() => {
    fetch("/api/categories")
      .then((response) => response.json())
      .then((data) => {
        setCategories((data.categories || []).filter((category) => category.showInHome).slice(0, 3));
        setCloudName(data.cloudName || import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "");
      })
      .catch(() => setCategories([]));
  }, []);
  const categoryStyles = [
    ["category-magnets", "▣"],
    ["category-gifts", "♡"],
    ["category-print", "⌂"]
  ];

  return (
    <main>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="eyebrow"><span aria-hidden="true">✦</span> Personalised gifts, made in India</p>
          <h1 id="hero-title">Your photos.<br /><em>Made to stick.</em></h1>
          <p className="hero-text">
            Turn everyday moments into colourful keepsakes, thoughtful gifts and playful little surprises.
          </p>
          <div className="hero-actions">
            <NavLink className="button button-primary" to="/create">Create a magnet <span aria-hidden="true">→</span></NavLink>
            <NavLink className="text-link" to="/shop">Explore the shop <span aria-hidden="true">↗</span></NavLink>
          </div>
          <div className="hero-note">
            <span className="hero-note-mark" aria-hidden="true">♥</span>
            <span>Personalised Gifts.<br /><strong>Crafted Creatively.</strong></span>
          </div>
        </div>

        <div className="fridge-door" aria-label="Illustration of a fridge covered with customer photo magnets">
          <div className="fridge-side" aria-hidden="true"></div>
          <div className="magnet magnet-one" aria-hidden="true"><div className="magnet-photo photo-a"></div><span>Our day</span></div>
          <div className="magnet magnet-two" aria-hidden="true"><div className="magnet-photo photo-b"></div><span>Little joy</span></div>
          <div className="magnet magnet-three" aria-hidden="true"><div className="magnet-photo photo-c"></div><span>Stay close</span></div>
          <div className="fridge-sticker" aria-hidden="true">made with<br />love <b>♥</b></div>
        </div>
      </section>

      <div className="ticker" aria-label="HappyWrap values">
        <span>GIFT A SMILE ✦ MAKE IT PERSONAL ✦ CELEBRATE THE LITTLE THINGS ✦</span>
      </div>

      <section className="section category-section" aria-labelledby="category-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">A happy little universe</p>
            <h2 id="category-title">Find your kind<br />of <em>happy.</em></h2>
          </div>
          <p className="section-intro">From keepsakes to craft supplies, discover something that feels just right.</p>
        </div>
        <div className="category-grid">
          {categories.map((category, index) => (
            <NavLink className="category-card" to={`/shop/${category.slug}`} key={category.id}>
              <div className={`category-art ${categoryStyles[index]?.[0] || "category-gifts"}`}>
                {category.imagePublicId && cloudName
                  ? <img src={`https://res.cloudinary.com/${cloudName}/image/upload/f_auto,q_auto,w_900/${category.imagePublicId}`} alt="" />
                  : <span aria-hidden="true">{categoryStyles[index]?.[1] || "✦"}</span>}
              </div>
              <div className="card-bottom">
                <div>
                  <h3>{category.name}</h3>
                  <p>{category.text}</p>
                </div>
                <span className="arrow" aria-hidden="true">↗</span>
              </div>
            </NavLink>
          ))}
        </div>
      </section>

      <section className="create-feature" aria-labelledby="create-title">
        <div className="feature-board">
          <div className="feature-magnet feature-magnet-one" aria-hidden="true"></div>
          <div className="feature-magnet feature-magnet-two" aria-hidden="true"></div>
          <p aria-hidden="true">A memory worth keeping!</p>
        </div>
        <div className="feature-copy">
          <p className="eyebrow">Create your own</p>
          <h2 id="create-title">A moment you<br />can <em>hold onto.</em></h2>
          <p>Upload a photo, choose your size, then preview your magnet before adding it to the cart.</p>
          <NavLink className="button button-dark" to="/create">Make a photo magnet <span aria-hidden="true">→</span></NavLink>
        </div>
      </section>

      <section className="section values" aria-labelledby="values-title">
        <div className="values-heading">
          <p className="eyebrow">Why HappyWrap?</p>
          <h2 id="values-title">Good gifts.<br /><em>Great feelings.</em></h2>
        </div>
        <div className="value-list">
          <article><span>01</span><div><h3>Made personal</h3><p>Your photos and ideas make every gift uniquely yours.</p></div><b aria-hidden="true">♡</b></article>
          <article><span>02</span><div><h3>Thoughtfully created</h3><p>We pay attention to the small details that make a gift special.</p></div><b aria-hidden="true">✦</b></article>
          <article><span>03</span><div><h3>Made to make you smile</h3><p>For celebrations, surprises or simply because.</p></div><b aria-hidden="true">☺</b></article>
        </div>
      </section>

      <section className="materials-section" aria-labelledby="materials-title">
        <div>
          <p className="eyebrow">For creators and small businesses</p>
          <h2 id="materials-title">Everything you need to start your business</h2>
          <p>Explore machines, materials and supplies for your next magnet project.</p>
        </div>
        <NavLink className="button button-dark" to="/shop/machines-and-materials">Machines &amp; Materials <span aria-hidden="true">→</span></NavLink>
      </section>

      <section className="cta-section" aria-labelledby="cta-title">
        <p className="eyebrow">Have an idea in mind?</p>
        <h2 id="cta-title">Let&apos;s create<br /><em>something wonderful.</em></h2>
        <p>Tell us what you are imagining. We will help turn it into a gift worth remembering.</p>
        <a className="button button-light" href="https://wa.me/919787778647" target="_blank" rel="noopener noreferrer">
          Say hello on WhatsApp <span aria-hidden="true">↗</span>
        </a>
      </section>
    </main>
  );
}

function Placeholder({ title }) {
  return (
    <main className="placeholder-page">
      <p className="eyebrow">HappyWrap</p>
      <h1>{title}</h1>
      <p>This page will be completed in the next build phase.</p>
    </main>
  );
}

function ToastViewport() {
  const [toasts, setToasts] = useState([]);
  useEffect(() => {
    let nextId = 0;
    const timers = new Map();
    const push = (message, type = "error") => {
      if (!message?.trim()) return;
      const id = ++nextId;
      setToasts((current) => [...current.slice(-2), { id, type, message: message.trim() }]);
      timers.set(id, window.setTimeout(() => {
        setToasts((current) => current.filter((toast) => toast.id !== id));
        timers.delete(id);
      }, 5000));
    };
    const observer = new MutationObserver(() => {
      document.querySelectorAll(".form-error, .admin-notice").forEach((element) => {
        if (element.dataset.toastHandled || !element.textContent.trim()) return;
        element.dataset.toastHandled = "true";
        element.classList.add("toast-source");
        push(element.textContent, element.classList.contains("admin-notice") ? "success" : "error");
      });
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    document.querySelectorAll(".form-error, .admin-notice").forEach((element) => {
      if (!element.dataset.toastHandled && element.textContent.trim()) {
        element.dataset.toastHandled = "true";
        element.classList.add("toast-source");
        push(element.textContent, element.classList.contains("admin-notice") ? "success" : "error");
      }
    });
    return () => {
      observer.disconnect();
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);
  return <div className="toast-viewport" aria-live="polite" aria-relevant="additions text">
    {toasts.map((toast) => <div className={`app-toast ${toast.type}`} key={toast.id} role={toast.type === "error" ? "alert" : "status"}>
      <span className="app-toast-mark" aria-hidden="true">{toast.type === "success" ? "✓" : "!"}</span><p>{toast.message}</p>
      <button type="button" aria-label="Dismiss notification" onClick={() => setToasts((current) => current.filter((item) => item.id !== toast.id))}>×</button>
    </div>)}
  </div>;
}

export default function App() {
  const location = useLocation();
  const isAdmin = location.pathname === "/admin" || location.pathname.startsWith("/admin/");
  return (
    <>
      {!isAdmin && <Header />}
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/shop" element={<ShopPage />} />
        <Route path="/shop/fridge-magnets/ready-made" element={<ReadyMadePage />} />
        <Route path="/shop/:category" element={<ShopPage />} />
        <Route path="/product/:slug" element={<ProductPage />} />
        <Route path="/create" element={<CreatePage />} />
        <Route path="/events" element={<EventsPage />} />
        <Route path="/workshops" element={<WorkshopsPage />} />
        <Route path="/workshops/:slug" element={<WorkshopsPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/admin/*" element={<AdminPage />} />
        <Route path="*" element={<Placeholder title="Page not found" />} />
      </Routes>
      {!isAdmin && <Footer />}
      <ToastViewport />
    </>
  );
}
