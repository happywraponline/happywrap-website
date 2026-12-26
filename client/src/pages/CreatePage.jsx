import { useEffect, useRef, useState } from "react";

const sizeOptions = [
  { name: "Square 5 × 5 cm", width: 1500, height: 1500 },
  { name: "Rectangle 7.5 × 5 cm", width: 2250, height: 1500 },
  { name: "Square 7.5 × 7.5 cm", width: 2250, height: 2250 }
];

export default function CreatePage() {
  const canvasRef = useRef(null);
  const [source, setSource] = useState(null);
  const [sourceName, setSourceName] = useState("");
  const [sourceSize, setSourceSize] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [shape, setShape] = useState("square");
  const [sizeIndex, setSizeIndex] = useState(0);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    const size = sizeOptions[sizeIndex];
    const previewWidth = 600;
    const previewHeight = Math.round(previewWidth * size.height / size.width);
    canvas.width = previewWidth;
    canvas.height = previewHeight;
    context.clearRect(0, 0, previewWidth, previewHeight);
    context.fillStyle = "#fffaf5";
    context.fillRect(0, 0, previewWidth, previewHeight);

    context.save();
    if (shape === "circle") {
      context.beginPath();
      context.arc(previewWidth / 2, previewHeight / 2, Math.min(previewWidth, previewHeight) / 2 - 4, 0, Math.PI * 2);
      context.clip();
    } else if (shape === "arch") {
      context.beginPath();
      context.moveTo(4, previewHeight - 4);
      context.lineTo(4, previewHeight * 0.38);
      context.quadraticCurveTo(previewWidth / 2, -previewHeight * 0.12, previewWidth - 4, previewHeight * 0.38);
      context.lineTo(previewWidth - 4, previewHeight - 4);
      context.closePath();
      context.clip();
    }

    if (source) {
      context.translate(previewWidth / 2, previewHeight / 2);
      context.rotate(rotation * Math.PI / 180);
      const coverScale = Math.max(previewWidth / source.naturalWidth, previewHeight / source.naturalHeight) * zoom;
      const drawWidth = source.naturalWidth * coverScale;
      const drawHeight = source.naturalHeight * coverScale;
      context.drawImage(source, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
      context.rotate(-rotation * Math.PI / 180);
      context.translate(-previewWidth / 2, -previewHeight / 2);
    } else {
      context.fillStyle = "#bde2dc";
      context.fillRect(0, 0, previewWidth, previewHeight);
      context.fillStyle = "#342b29";
      context.font = "900 38px Nunito, sans-serif";
      context.textAlign = "center";
      context.fillText("Add your photo", previewWidth / 2, previewHeight / 2);
    }
    context.restore();

    if (caption.trim()) {
      context.save();
      context.fillStyle = "rgba(52,43,41,.78)";
      context.font = "700 26px DM Sans, sans-serif";
      context.textAlign = "center";
      context.fillText(caption.trim().slice(0, 40), previewWidth / 2, previewHeight - 24);
      context.restore();
    }
  }, [source, zoom, rotation, shape, sizeIndex, caption]);

  function handleFile(event) {
    const file = event.target.files?.[0];
    setError("");
    setStatus("");
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/heic", "image/heif"].includes(file.type) && !/\.(heic|heif)$/i.test(file.name)) {
      setError("Please choose a JPG, PNG, HEIC or HEIF photo.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("The photo is larger than 10 MB.");
      return;
    }

    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      setSource(image);
      setSourceName(file.name);
      setSourceSize({ width: image.naturalWidth, height: image.naturalHeight });
      setZoom(1);
      setRotation(0);
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      setError("This HEIC/HEIF photo could not be previewed by the browser. Please choose a JPG or PNG copy.");
      URL.revokeObjectURL(url);
    };
    image.src = url;
  }

  const selectedSize = sizeOptions[sizeIndex];
  const printWidthCm = selectedSize.width === 2250 ? 7.5 : 5;
  const printHeightCm = selectedSize.height === 1500 ? 5 : 7.5;
  const longestSourceSide = sourceSize ? Math.max(sourceSize.width, sourceSize.height) : 0;
  const lowResolution = sourceSize && longestSourceSide / 300 * 2.54 < Math.max(printWidthCm, printHeightCm);

  async function exportBlob() {
    const canvas = document.createElement("canvas");
    const size = sizeOptions[sizeIndex];
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    context.fillStyle = "#fffaf5";
    context.fillRect(0, 0, canvas.width, canvas.height);

    context.save();
    if (shape === "circle") {
      context.beginPath();
      context.arc(canvas.width / 2, canvas.height / 2, Math.min(canvas.width, canvas.height) / 2 - 10, 0, Math.PI * 2);
      context.clip();
    } else if (shape === "arch") {
      context.beginPath();
      context.moveTo(10, canvas.height - 10);
      context.lineTo(10, canvas.height * 0.38);
      context.quadraticCurveTo(canvas.width / 2, -canvas.height * 0.12, canvas.width - 10, canvas.height * 0.38);
      context.lineTo(canvas.width - 10, canvas.height - 10);
      context.closePath();
      context.clip();
    }

    if (source) {
      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate(rotation * Math.PI / 180);
      const coverScale = Math.max(canvas.width / source.naturalWidth, canvas.height / source.naturalHeight) * zoom;
      context.drawImage(source, -source.naturalWidth * coverScale / 2, -source.naturalHeight * coverScale / 2, source.naturalWidth * coverScale, source.naturalHeight * coverScale);
    }
    context.restore();

    if (caption.trim()) {
      context.fillStyle = "rgba(52,43,41,.78)";
      context.font = `${Math.round(canvas.height * 0.04)}px DM Sans, sans-serif`;
      context.textAlign = "center";
      context.fillText(caption.trim().slice(0, 40), canvas.width / 2, canvas.height - canvas.height * 0.04);
    }

    let quality = 0.92;
    let blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    while (blob && blob.size > 10 * 1024 * 1024 && quality > 0.5) {
      quality -= 0.08;
      blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    }
    return blob;
  }

  async function uploadAndAdd() {
    setError("");
    setStatus("");
    if (!source) {
      setError("Choose a photo first.");
      return;
    }
    try {
      setStatus("Preparing your magnet…");
      const blob = await exportBlob();
      if (!blob) throw new Error("Could not export the magnet preview.");

      const signatureResponse = await fetch("/api/uploads/signature", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folder: "happywrap/customer-photos" })
      });
      const signature = await signatureResponse.json();
      if (!signatureResponse.ok) throw new Error(signature.error || "Photo upload is unavailable.");

      const form = new FormData();
      form.append("file", blob, "happywrap-magnet.jpg");
      form.append("timestamp", String(signature.timestamp));
      form.append("api_key", signature.apiKey);
      form.append("signature", signature.signature);
      form.append("folder", signature.folder);
      form.append("type", signature.type);
      form.append("allowed_formats", signature.allowedFormats);
      form.append("max_file_size", signature.maxFileSize);

      const uploadResponse = await fetch(`https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`, {
        method: "POST",
        body: form
      });
      const upload = await uploadResponse.json();
      if (!uploadResponse.ok) throw new Error(upload.error?.message || "Photo upload failed.");

      await fetch("/api/uploads/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ publicId: upload.public_id })
      });

      const cart = JSON.parse(localStorage.getItem("happywrap_cart") || "[]");
      cart.push({
        key: JSON.stringify(["custom-magnet", upload.public_id]),
        productId: null,
        name: "Custom fridge magnet",
        slug: "create-your-magnet",
        price: 0,
        quantity: 1,
        options: { size: selectedSize.name, shape, caption: caption.trim() },
        photoPublicId: upload.public_id
      });
      localStorage.setItem("happywrap_cart", JSON.stringify(cart));
      setStatus("Your custom magnet was uploaded and added to the cart.");
    } catch (requestError) {
      setError(requestError.message);
      setStatus("");
    }
  }

  return (
    <main className="create-page">
      <section className="create-heading" aria-labelledby="create-page-title">
        <p className="eyebrow">Create your own</p>
        <h1 id="create-page-title">Make a magnet<br />with <em>your moment.</em></h1>
      </section>

      <section className="create-builder">
        <div className="preview-column">
          <div className="preview-frame">
            <canvas ref={canvasRef} aria-label="Live magnet preview"></canvas>
          </div>
          {lowResolution && <p className="resolution-warning" role="status">This source may be too small to print well at the selected size.</p>}
          <p className="privacy-note">Customer photos are retained for 60 days after delivery or cancellation. Expired photos can only be deleted when an admin uses the confirmed cleanup action in the admin panel.</p>
        </div>

        <div className="builder-controls">
          {error && <p className="form-error" role="alert">{error}</p>}
          {status && <p className="cart-message" role="status">{status}</p>}
          <label className="file-control">Choose photo<input type="file" accept="image/jpeg,image/png,image/heic,image/heif,.heic,.heif" onChange={handleFile} /></label>
          {sourceName && <p className="source-name">{sourceName}</p>}

          <div className="control-group">
            <span>Size</span>
            <div className="choice-row">
              {sizeOptions.map((size, index) => <button type="button" className={sizeIndex === index ? "active" : ""} key={size.name} onClick={() => setSizeIndex(index)}>{size.name}</button>)}
            </div>
          </div>

          <div className="control-group">
            <span>Shape</span>
            <div className="choice-row">
              {["square", "circle", "arch"].map((option) => <button type="button" className={shape === option ? "active" : ""} key={option} onClick={() => setShape(option)}>{option}</button>)}
            </div>
          </div>

          <label>Zoom<input type="range" min="1" max="3" step="0.05" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /></label>
          <label>Rotate<input type="range" min="-180" max="180" step="1" value={rotation} onChange={(event) => setRotation(Number(event.target.value))} /></label>
          <label>Short caption<input type="text" maxLength="40" value={caption} onChange={(event) => setCaption(event.target.value)} placeholder="Optional" /></label>

          <button className="button button-primary upload-magnet" type="button" onClick={uploadAndAdd}>Upload &amp; add to cart <span aria-hidden="true">→</span></button>
        </div>
      </section>
    </main>
  );
}
