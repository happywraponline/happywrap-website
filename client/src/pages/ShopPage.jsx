import { useEffect, useState } from "react";
import { NavLink, useParams } from "react-router-dom";

function formatPrice(paise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(paise / 100);
}

function imageUrl(publicId) {
  if (!publicId) return "";
  return `https://res.cloudinary.com/${import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "demo"}/image/upload/f_auto,q_auto,w_900/${publicId}`;
}

export default function ShopPage() {
  const { category } = useParams();
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const [categoryResponse, productResponse] = await Promise.all([
          fetch("/api/categories", { signal: controller.signal }),
          fetch(category ? `/api/products?category=${encodeURIComponent(category)}` : "/api/products", { signal: controller.signal })
        ]);
        if (!categoryResponse.ok) throw new Error("Could not load categories.");
        if (!productResponse.ok) throw new Error("Could not load products.");
        const categoryData = await categoryResponse.json();
        const productData = await productResponse.json();
        setCategories(categoryData.categories);
        setProducts(productData.products);
      } catch (requestError) {
        if (requestError.name !== "AbortError") setError(requestError.message);
      } finally {
        setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [category]);

  return (
    <main className="shop-page">
      <section className="shop-heading" aria-labelledby="shop-title">
        <p className="eyebrow">The HappyWrap shop</p>
        <h1 id="shop-title">{category ? categories.find((item) => item.slug === category)?.name || "Shop category" : "All four categories"}</h1>
      </section>

      <nav className="category-filter" aria-label="Product categories">
        <NavLink to="/shop" end className={!category ? "active" : ""}>All</NavLink>
        {categories.map((item) => (
          <NavLink key={item.id} to={`/shop/${item.slug}`} className={category === item.slug ? "active" : ""}>
            {item.name}
          </NavLink>
        ))}
      </nav>

      {loading && <p className="state-message" role="status">Loading products…</p>}
      {error && <p className="state-message form-error" role="alert">{error}</p>}
      {!loading && !error && products.length === 0 && <p className="state-message">No products are available in this category yet.</p>}

      {!loading && !error && products.length > 0 && (
        <div className="product-grid">
          {products.map((product) => (
            <article className="product-card" key={product.id}>
              <NavLink to={`/product/${product.slug}`} className="product-card-image" aria-label={`View ${product.name}`}>
                {product.images[0]?.publicId
                  ? <img src={imageUrl(product.images[0].publicId)} alt={product.name} />
                  : <span className="image-placeholder" aria-label="No product image">HW</span>}
              </NavLink>
              <div className="product-card-copy">
                <p>{product.category.name}</p>
                <h2><NavLink to={`/product/${product.slug}`}>{product.name}</NavLink></h2>
                <strong>{formatPrice(product.price)}</strong>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
