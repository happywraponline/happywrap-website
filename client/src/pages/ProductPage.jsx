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
  return `https://res.cloudinary.com/${import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "demo"}/image/upload/f_auto,q_auto,w_1200/${publicId}`;
}

export default function ProductPage() {
  const { slug } = useParams();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedImage, setSelectedImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [selectedOptions, setSelectedOptions] = useState({});
  const [cartMessage, setCartMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(`/api/products/${encodeURIComponent(slug)}`, { signal: controller.signal });
        if (!response.ok) throw new Error(response.status === 404 ? "Product not found." : "Could not load product.");
        const data = await response.json();
        setProduct(data.product);
      } catch (requestError) {
        if (requestError.name !== "AbortError") setError(requestError.message);
      } finally {
        setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [slug]);

  function addToCart() {
    if (!product) return;
    const cart = JSON.parse(localStorage.getItem("happywrap_cart") || "[]");
    const key = JSON.stringify([product.id, selectedOptions]);
    const existing = cart.find((item) => item.key === key);
    const next = existing
      ? cart.map((item) => item.key === key ? { ...item, quantity: item.quantity + quantity } : item)
      : [...cart, { key, productId: product.id, name: product.name, slug: product.slug, price: product.price, quantity, options: selectedOptions }];
    localStorage.setItem("happywrap_cart", JSON.stringify(next));
    setCartMessage("Added to your cart.");
  }

  if (loading) return <main className="product-page"><p className="state-message" role="status">Loading product…</p></main>;
  if (error) return <main className="product-page"><p className="state-message form-error" role="alert">{error}</p><NavLink className="text-link" to="/shop">Back to shop</NavLink></main>;
  if (!product) return null;

  return (
    <main className="product-page">
      <nav className="breadcrumb" aria-label="Breadcrumb"><NavLink to="/shop">Shop</NavLink><span aria-hidden="true">/</span><NavLink to={`/shop/${product.category.slug}`}>{product.category.name}</NavLink></nav>
      <section className="product-detail" aria-labelledby="product-title">
        <div className="product-gallery">
          <div className="product-main-image">
            {product.images[selectedImage]?.publicId
              ? <img src={imageUrl(product.images[selectedImage].publicId)} alt={product.name} />
              : <span className="image-placeholder" aria-label="No product image">HW</span>}
          </div>
          {product.images.length > 1 && (
            <div className="product-thumbnails" aria-label="Product photos">
              {product.images.map((image, index) => (
                <button type="button" className={selectedImage === index ? "active" : ""} key={image.id} onClick={() => setSelectedImage(index)} aria-label={`View photo ${index + 1}`}>
                  <img src={imageUrl(image.publicId)} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="product-info">
          <p className="eyebrow">{product.category.name}</p>
          <h1 id="product-title">{product.name}</h1>
          <strong className="product-price">{formatPrice(product.price)}</strong>
          <p className="product-description">{product.description || "No description has been added yet."}</p>

          {product.options.map((option) => (
            <label className="product-option" key={option.id}>
              {option.name}
              <select value={selectedOptions[option.name] || ""} onChange={(event) => setSelectedOptions({ ...selectedOptions, [option.name]: event.target.value })}>
                <option value="">Choose {option.name}</option>
                {(Array.isArray(option.values) ? option.values : []).map((value) => <option key={String(value)} value={String(value)}>{String(value)}</option>)}
              </select>
            </label>
          ))}

          <div className="quantity-row">
            <span>Quantity</span>
            <div>
              <button type="button" aria-label="Decrease quantity" onClick={() => setQuantity((value) => Math.max(1, value - 1))}>−</button>
              <output aria-label="Quantity">{quantity}</output>
              <button type="button" aria-label="Increase quantity" onClick={() => setQuantity((value) => value + 1)}>+</button>
            </div>
          </div>
          <button className="button button-primary add-cart" type="button" onClick={addToCart}>Add to cart <span aria-hidden="true">→</span></button>
          {cartMessage && <p role="status" className="cart-message">{cartMessage}</p>}
        </div>
      </section>
    </main>
  );
}
