import { NavLink, Route, Routes } from "react-router-dom";
import { useEffect, useState } from "react";
import AdminPage from "./pages/AdminPage";
import ShopPage from "./pages/ShopPage";
import ProductPage from "./pages/ProductPage";
import CreatePage from "./pages/CreatePage";
import CartPage from "./pages/CartPage";
import CheckoutPage from "./pages/CheckoutPage";
import EventsPage from "./pages/EventsPage";
import WorkshopsPage from "./pages/WorkshopsPage";

const routes = [
  { path: "/", label: "Home", end: true },
  { path: "/shop", label: "Shop" },
  { path: "/create", label: "Create" },
  { path: "/events", label: "Events" },
  { path: "/workshops", label: "Workshops" }
];

function Header() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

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
        {routes.slice(1).map((route) => (
          <NavLink key={route.path} to={route.path} onClick={() => setOpen(false)}>
            {route.label}
          </NavLink>
        ))}
        <NavLink className="nav-cta" to="/cart" onClick={() => setOpen(false)}>
          Cart
        </NavLink>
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
        <NavLink to="/events">Events</NavLink>
      </nav>
      <small>© {new Date().getFullYear()} HappyWrap.</small>
    </footer>
  );
}

function Home() {
  const categories = [
    { name: "Fridge Magnets", text: "Keep favourite moments close.", className: "category-magnets", icon: "▣" },
    { name: "Personalised Gifts", text: "Made one of a kind, just for them.", className: "category-gifts", icon: "♡" },
    { name: "3D Printed Gifts", text: "Creative ideas, shaped in 3D.", className: "category-print", icon: "⌂" },
    { name: "Machines & Materials", text: "Everything for your next magnet project.", className: "category-materials", icon: "✦" }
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
          {categories.map((category) => (
            <NavLink className="category-card" to="/shop" key={category.name}>
              <div className={`category-art ${category.className}`}>
                <span aria-hidden="true">{category.icon}</span>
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
          <p>Upload a photo, choose your size and shape, then preview your magnet before adding it to the cart.</p>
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

export default function App() {
  return (
    <>
      <div className="announcement">Little things. Big smiles. Made personal. <span aria-hidden="true">✦</span></div>
      <Header />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/shop" element={<ShopPage />} />
        <Route path="/shop/:category" element={<ShopPage />} />
        <Route path="/product/:slug" element={<ProductPage />} />
        <Route path="/create" element={<CreatePage />} />
        <Route path="/events" element={<EventsPage />} />
        <Route path="/workshops" element={<WorkshopsPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Placeholder title="Page not found" />} />
      </Routes>
      <Footer />
    </>
  );
}
