import { useEffect, useState } from "react";
import { NavLink, useParams } from "react-router-dom";
import { useCart } from "../CartContext";

function formatPrice(paise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(paise / 100);
}

function imageUrl(cloudName, publicId) {
  if (!cloudName || !publicId) return "";
  return `https://res.cloudinary.com/${cloudName}/image/upload/f_auto,q_auto,w_1200/${publicId}`;
}

export default function ProductPage() {
  const { slug } = useParams();
  const { addItem } = useCart();
  const [product, setProduct] = useState(null);
  const [cloudName, setCloudName] = useState(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedImage, setSelectedImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [selectedOptions, setSelectedOptions] = useState({});
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [machineChoice, setMachineChoice] = useState("cart");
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
        setCloudName(data.cloudName || import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "");
        setSelectedVariantId("");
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
    if (product.category.orderMode === "WHATSAPP") return;
    if (product.variants?.length && !selectedVariantId) return;
    const key = JSON.stringify([product.id, selectedOptions]);
    const variant = product.variants?.find((item) => item.id === selectedVariantId);
    addItem({
      key: JSON.stringify([product.id, variant?.id || null, selectedOptions]),
      productId: product.id,
      variantId: variant?.id || null,
      name: product.name,
      slug: product.slug,
      price: variant?.price ?? product.price,
      orderMode: product.category.orderMode,
      quantity,
      options: {
        ...selectedOptions,
        ...(variant ? { Size: variant.label } : {})
      }
    });
    setCartMessage("Added to your cart.");
  }

  function sendWhatsApp() {
    if (!product) return;
    const variant = product.variants?.find((item) => item.id === selectedVariantId);
    if (product.variants?.length && !variant) return;
    const price = variant?.price ?? product.price;
    const pageLink = `${window.location.origin}/product/${product.slug}`;
    const message = [
      "Hi HappyWrap!",
      `I would like to order: ${product.name}`,
      variant ? `Size: ${variant.label}` : "",
      `Quantity: ${quantity}`,
      `Price: ${formatPrice(price)}`
    ].concat(pageLink ? `Page: ${pageLink}` : []).filter(Boolean).join("\n");
    window.open(`https://wa.me/919787778647?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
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
            {product.images[selectedImage]?.publicId && cloudName
              ? <img src={imageUrl(cloudName, product.images[selectedImage].publicId)} alt={product.name} />
              : <span className="image-placeholder" aria-label="No product image">HW</span>}
          </div>
          {product.images.length > 1 && (
            <div className="product-thumbnails" aria-label="Product photos">
              {product.images.map((image, index) => (
                <button type="button" className={selectedImage === index ? "active" : ""} key={image.id} onClick={() => setSelectedImage(index)} aria-label={`View photo ${index + 1}`}>
                  <img src={imageUrl(cloudName, image.publicId)} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="product-info">
          <p className="eyebrow">{product.category.name}</p>
          <h1 id="product-title">{product.name}</h1>
          {(() => {
            const selectedVariant = product.variants?.find((item) => item.id === selectedVariantId);
            const current = selectedVariant?.price ?? product.price;
            const compare = selectedVariant?.compareAtPrice ?? product.compareAtPrice;
            return (
              <div className="product-price-row">
                <strong className="product-price">{formatPrice(current)}</strong>
                {compare && compare > current && <del>{formatPrice(compare)}</del>}
              </div>
            );
          })()}
          <p className="product-description">{product.description || "No description has been added yet."}</p>

          {product.variants?.length > 0 && (
            <fieldset className="variant-picker">
              <legend>Choose a size</legend>
              {product.variants.map((variant) => (
                <label key={variant.id}>
                  <input
                    type="radio"
                    name="product-variant"
                    value={variant.id}
                    checked={selectedVariantId === variant.id}
                    onChange={() => setSelectedVariantId(variant.id)}
                  />
                  <span>{variant.label}</span>
                  <span className="variant-price"><strong>{formatPrice(variant.price)}</strong>{variant.compareAtPrice > variant.price && <del>{formatPrice(variant.compareAtPrice)}</del>}</span>
                </label>
              ))}
            </fieldset>
          )}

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
          {product.category.slug === "machines-and-materials" && (
            <fieldset className="machine-order-choice">
              <legend>Choose how to order</legend>
              <label><input type="radio" name="machine-order" checked={machineChoice === "cart"} onChange={() => setMachineChoice("cart")} />Add to cart</label>
              <label><input type="radio" name="machine-order" checked={machineChoice === "whatsapp"} onChange={() => setMachineChoice("whatsapp")} />Enquire on WhatsApp</label>
            </fieldset>
          )}
          {product.category.orderMode === "WHATSAPP" || (product.category.slug === "machines-and-materials" && machineChoice === "whatsapp") ? (
            <button
              className="button button-primary add-cart"
              type="button"
              disabled={product.variants?.length > 0 && !selectedVariantId}
              onClick={sendWhatsApp}
            >
              Send order on WhatsApp <span aria-hidden="true">↗</span>
            </button>
          ) : (
            <button
              className="button button-primary add-cart"
              type="button"
              disabled={product.variants?.length > 0 && !selectedVariantId}
              onClick={addToCart}
            >
              Add to cart <span aria-hidden="true">→</span>
            </button>
          )}
          {cartMessage && <p role="status" className="cart-message">{cartMessage}</p>}
        </div>
      </section>
    </main>
  );
}
