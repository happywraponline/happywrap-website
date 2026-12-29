import { useEffect, useState } from "react";
import { NavLink, useLocation, useParams, useSearchParams } from "react-router-dom";

export function formatPrice(paise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(paise / 100);
}

function productImageUrl(cloudName, publicId, width = 900) {
  if (!cloudName || !publicId) return "";
  return `https://res.cloudinary.com/${cloudName}/image/upload/f_auto,q_auto,w_${width}/${publicId}`;
}

function CategoryMenu({ categories, activeSlug }) {
  return (
    <nav className="category-filter" aria-label="Shop categories">
      <NavLink to="/shop" end className={!activeSlug ? "active" : ""}>All categories</NavLink>
      {categories.map((category) => (
        <NavLink
          key={category.id}
          to={`/shop/${category.slug}`}
          className={activeSlug === category.slug ? "active" : ""}
        >
          {category.name}
        </NavLink>
      ))}
    </nav>
  );
}

function CategoryCard({ category }) {
  const classes = {
    "fridge-magnets": "category-magnets",
    "personalised-gifts": "category-gifts",
    "3d-printed-gifts": "category-print",
    "machines-and-materials": "category-materials"
  };
  const symbols = {
    "fridge-magnets": "▣",
    "personalised-gifts": "♡",
    "3d-printed-gifts": "⌂",
    "machines-and-materials": "✦"
  };
  return (
    <NavLink className="category-card shop-category-card" to={`/shop/${category.slug}`}>
      <div className={`category-art ${classes[category.slug] || "category-gifts"}`}>
        <span aria-hidden="true">{symbols[category.slug] || "✦"}</span>
      </div>
      <div className="card-bottom">
        <h3>{category.name}</h3>
        <span className="arrow" aria-hidden="true">↗</span>
      </div>
    </NavLink>
  );
}

export function ReadyMadePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const theme = searchParams.get("theme") || "RELIGION";
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [cloudName, setCloudName] = useState(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const themes = ["RELIGION", "CHARACTERS", "QUOTE", "OTHERS"];

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const [categoryResponse, productResponse] = await Promise.all([
          fetch("/api/categories", { signal: controller.signal }),
          fetch(`/api/products?category=fridge-magnets&theme=${encodeURIComponent(theme)}`, { signal: controller.signal })
        ]);
        if (!categoryResponse.ok || !productResponse.ok) throw new Error("Could not load ready-made magnets.");
        const categoryData = await categoryResponse.json();
        const productData = await productResponse.json();
        setCategories(categoryData.categories);
        setProducts(productData.products);
        setCloudName(productData.cloudName || categoryData.cloudName || import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "");
      } catch (requestError) {
        if (requestError.name !== "AbortError") setError(requestError.message);
      } finally {
        setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [theme]);

  return (
    <main className="shop-page">
      <section className="shop-heading">
        <p className="eyebrow">Fridge Magnets</p>
        <h1>Readily available photo magnets</h1>
      </section>
      <CategoryMenu categories={categories} activeSlug="fridge-magnets" />
      <div className="ready-tabs" role="tablist" aria-label="Magnet themes">
        {themes.map((item) => (
          <button
            type="button"
            role="tab"
            aria-selected={theme === item}
            className={theme === item ? "active" : ""}
            key={item}
            onClick={() => setSearchParams({ theme: item })}
          >
            {item.charAt(0) + item.slice(1).toLowerCase()}
          </button>
        ))}
      </div>
      {loading && <p className="state-message" role="status">Loading magnets…</p>}
      {error && <p className="state-message form-error" role="alert">{error}</p>}
      {!loading && !error && products.length === 0 && <p className="state-message">No magnets are available in this theme yet.</p>}
      {!loading && !error && products.length > 0 && (
        <div className="product-grid">
          {products.map((product) => (
            <article className="product-card" key={product.id}>
              <NavLink to={`/product/${product.slug}`} className="product-card-image">
                {product.images?.[0]?.publicId && cloudName
                  ? <img src={productImageUrl(cloudName, product.images[0].publicId)} alt={product.name} />
                  : <span className="image-placeholder">HW</span>}
              </NavLink>
              <div className="product-card-copy">
                <p>{product.category.name}</p>
                <h2><NavLink to={`/product/${product.slug}`}>{product.name}</NavLink></h2>
                {product.variants?.[0] && <strong>{formatPrice(product.variants[0].price)}</strong>}
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}

export default function ShopPage() {
  const { category } = useParams();
  const location = useLocation();
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [cloudName, setCloudName] = useState(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const categoryResponse = await fetch("/api/categories", { signal: controller.signal });
        if (!categoryResponse.ok) throw new Error("Could not load categories.");
        const categoryData = await categoryResponse.json();
        setCategories(categoryData.categories);
        setCloudName(categoryData.cloudName || import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "");

        if (!category) {
          setProducts([]);
          setLoading(false);
          return;
        }
        if (!categoryData.categories.some((item) => item.slug === category)) {
          setError("not found");
          setLoading(false);
          return;
        }
        if (category !== "fridge-magnets") {
          const productResponse = await fetch(`/api/products?category=${encodeURIComponent(category)}`, { signal: controller.signal });
          if (!productResponse.ok) throw new Error("Could not load products.");
          const productData = await productResponse.json();
          setProducts(productData.products);
          setCloudName(productData.cloudName || categoryData.cloudName || import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "");
        } else {
          setProducts([]);
        }
      } catch (requestError) {
        if (requestError.name !== "AbortError") setError(requestError.message);
      } finally {
        setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [category, location.pathname]);

  if (loading) return <main className="shop-page"><p className="state-message" role="status">Loading shop…</p></main>;

  if (error) {
    return (
      <main className="shop-page">
        <CategoryMenu categories={categories} activeSlug={category} />
        <p className="state-message form-error" role="alert">{error === "not found" ? "Category not found." : error}</p>
      </main>
    );
  }

  if (!category) {
    return (
      <main className="shop-page">
        <section className="shop-heading">
          <p className="eyebrow">The HappyWrap shop</p>
          <h1>All categories</h1>
        </section>
        <div className="category-grid shop-category-grid">
          {categories.map((item) => <CategoryCard category={item} key={item.id} />)}
        </div>
      </main>
    );
  }

  const activeCategory = categories.find((item) => item.slug === category);
  return (
    <main className="shop-page">
      <section className="shop-heading">
        <p className="eyebrow">The HappyWrap shop</p>
        <h1>{activeCategory?.name}</h1>
      </section>
      <CategoryMenu categories={categories} activeSlug={category} />
      {category === "fridge-magnets" ? (
        <div className="fridge-choice-grid">
          <NavLink className="fridge-choice" to="/create">
            <span aria-hidden="true">▣</span>
            <h2>Make your own photo magnets</h2>
            <p>Upload photos and create your own bundle.</p>
            <b aria-hidden="true">↗</b>
          </NavLink>
          <NavLink className="fridge-choice" to="/shop/fridge-magnets/ready-made">
            <span aria-hidden="true">♡</span>
            <h2>Readily available photo magnets</h2>
            <p>Browse ready-made themes and sizes.</p>
            <b aria-hidden="true">↗</b>
          </NavLink>
        </div>
      ) : products.length === 0 ? (
        <p className="state-message">No products are available in this category yet.</p>
      ) : (
        <div className="product-grid">
          {products.map((product) => (
            <article className="product-card" key={product.id}>
              <NavLink to={`/product/${product.slug}`} className="product-card-image">
                {product.images?.[0]?.publicId && cloudName
                  ? <img src={productImageUrl(cloudName, product.images[0].publicId)} alt={product.name} />
                  : <span className="image-placeholder">HW</span>}
              </NavLink>
              <div className="product-card-copy">
                <p>{product.category.name}</p>
                <h2><NavLink to={`/product/${product.slug}`}>{product.name}</NavLink></h2>
                {product.variants?.[0] ? <strong>{formatPrice(product.variants[0].price)}</strong> : <strong>{formatPrice(product.price)}</strong>}
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
