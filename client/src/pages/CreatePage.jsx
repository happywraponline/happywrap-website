import { useEffect, useRef, useState } from "react";
import { useCart } from "../CartContext";

const SIZE_OPTIONS = [
  { id: "SQUARE_50", name: "Square 50 × 50 mm", badge: "SQUARE PHOTO MAGNETS", width: 1181, height: 1181 },
  { id: "RECTANGLE_63_89", name: "Rectangle 63.5 × 89 mm", badge: "RECTANGLE PHOTO MAGNETS", width: 1500, height: 2102 }
];

function makeId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
}

async function decodePhoto(file) {
  let sourceFile = file;
  if (/\.hei(c|f)$/i.test(file.name) || file.type === "image/heic" || file.type === "image/heif") {
    const { default: heic2any } = await import("heic2any");
    const converted = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.92 });
    sourceFile = Array.isArray(converted) ? converted[0] : converted;
  }

  if ("createImageBitmap" in window) {
    try {
      const bitmap = await createImageBitmap(sourceFile, { imageOrientation: "from-image" });
      return { image: bitmap, width: bitmap.width, height: bitmap.height, blob: sourceFile };
    } catch {
      // Fall through to HTMLImageElement for browsers that do not support createImageBitmap options.
    }
  }

  const url = URL.createObjectURL(sourceFile);
  const image = await new Promise((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = reject;
    element.src = url;
  });
  URL.revokeObjectURL(url);
  return { image, width: image.naturalWidth, height: image.naturalHeight, blob: sourceFile };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function drawCroppedPhoto(context, photo, frameWidth, frameHeight) {
  const crop = photo.crop || { x: 0, y: 0, zoom: 0, rotation: 0, background: "#fffaf5" };
  const zoomScale = Math.max(0.2, 1 + (Number(crop.zoom) || 0) / 100);
  const angle = crop.rotation * Math.PI / 180;
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  const coverScale = Math.max(
    (frameWidth + 2 * frameHeight * sin) / photo.width,
    (frameHeight + 2 * frameWidth * sin) / photo.height
  ) * zoomScale;
  const drawWidth = photo.width * coverScale;
  const drawHeight = photo.height * coverScale;
  const rotatedWidth = drawWidth * cos + drawHeight * sin;
  const rotatedHeight = drawHeight * cos + drawWidth * sin;
  const maxX = Math.max(0, (rotatedWidth - frameWidth) / 2);
  const maxY = Math.max(0, (rotatedHeight - frameHeight) / 2);
  const x = clamp(crop.x, -1, 1) * maxX;
  const y = clamp(crop.y, -1, 1) * maxY;

  context.fillStyle = crop.background || "#fffaf5";
  context.fillRect(0, 0, frameWidth, frameHeight);
  context.save();
  context.translate(frameWidth / 2 + x, frameHeight / 2 + y);
  context.rotate(angle);
  context.drawImage(photo.image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  context.restore();
}

export default function CreatePage() {
  const { addItem } = useCart();
  const dialogRef = useRef(null);
  const frameRef = useRef(null);
  const dragRef = useRef(null);
  const [sizeId, setSizeId] = useState("SQUARE_50");
  const [photos, setPhotos] = useState([]);
  const [bundles, setBundles] = useState([]);
  const [bundleId, setBundleId] = useState("");
  const [showAllBundles, setShowAllBundles] = useState(false);
  const [notes, setNotes] = useState("");
  const [cropPhotoId, setCropPhotoId] = useState(null);
  const [cropDraft, setCropDraft] = useState(null);
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);
  const [pendingBundle, setPendingBundle] = useState(null);
  const [selectedRemoveIds, setSelectedRemoveIds] = useState([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const size = SIZE_OPTIONS.find((option) => option.id === sizeId);
  const selectedBundle = bundles.find((bundle) => bundle.id === bundleId);

  useEffect(() => {
    const controller = new AbortController();
    async function loadBundles() {
      setError("");
      try {
        const response = await fetch(`/api/magnet-bundles?size=${encodeURIComponent(sizeId)}`, {
          signal: controller.signal
        });
        const text = await response.text();
        const data = text ? JSON.parse(text) : {};
        if (!response.ok) throw new Error(data.error || "Could not load bundles.");
        setBundles(data.bundles || []);
        setBundleId((current) => {
          if (current && data.bundles?.some((bundle) => bundle.id === current)) return current;
          return data.bundles?.[0]?.id || "";
        });
      } catch (requestError) {
        if (requestError.name !== "AbortError") setError(requestError.message);
      }
    }
    loadBundles();
    return () => controller.abort();
  }, [sizeId]);

  function defaultCrop() {
    return { x: 0, y: 0, zoom: 0, rotation: 0, background: "#fffaf5" };
  }

  async function addFiles(fileList) {
    const incoming = Array.from(fileList || []);
    const added = [];
    setError("");
    for (const file of incoming) {
      if (!/\.(jpe?g|png|hei(c|f))$/i.test(file.name) && !["image/jpeg", "image/png", "image/heic", "image/heif"].includes(file.type)) {
        setError("Please choose JPG, PNG, HEIC or HEIF photos.");
        continue;
      }
      if (file.size > 30 * 1024 * 1024) {
        setError("A source photo is larger than 30 MB.");
        continue;
      }
      try {
        const decoded = await decodePhoto(file);
        const photo = {
          id: makeId(),
          name: file.name,
          image: decoded.image,
          width: decoded.width,
          height: decoded.height,
          crop: defaultCrop(),
          uploadId: null,
          uploadStatus: "Ready",
          ready: true
        };
        added.push(photo);
      } catch {
        setError("A HEIC photo could not be decoded. Please use a JPG or PNG copy.");
      }
    }
    if (added.length) {
      setPhotos((current) => [...current, ...added]);
      openCrop(added[0]);
    }
  }

  function changeSize(nextSizeId) {
    if (nextSizeId === sizeId) return;
    setSizeId(nextSizeId);
    setPhotos((current) => current.map((photo) => ({ ...photo, crop: defaultCrop(), uploadId: null, uploadStatus: "Ready" })));
  }

  function duplicateRemaining() {
    if (!selectedBundle) return;
    if (photos.length >= selectedBundle.pieces) {
      setError("The bundle already has the maximum number of photos.");
      return;
    }
    if (photos.length === 0) {
      setError("Add at least one photo before filling duplicates.");
      return;
    }
    setPhotos((current) => {
      const next = [...current];
      let sourceIndex = 0;
      while (next.length < selectedBundle.pieces) {
        const source = current[sourceIndex % current.length];
        next.push({
          ...source,
          id: makeId(),
          name: `${source.name} duplicate`,
          crop: { ...source.crop },
          uploadId: null,
          uploadStatus: "Ready"
        });
        sourceIndex += 1;
      }
      return next;
    });
  }

  function chooseBundle(nextBundleId) {
    const nextBundle = bundles.find((bundle) => bundle.id === nextBundleId);
    if (!nextBundle) return;
    if (nextBundle.pieces < photos.length) {
      setPendingBundle(nextBundle);
      setSelectedRemoveIds([]);
      setRemoveDialogOpen(true);
      return;
    }
    setBundleId(nextBundleId);
  }

  function confirmRemovePhotos() {
    if (!pendingBundle) return;
    const keepCount = photos.length - selectedRemoveIds.length;
    if (keepCount > pendingBundle.pieces) {
      setError(`Remove ${keepCount - pendingBundle.pieces} more photo(s).`);
      return;
    }
    setPhotos((current) => current.filter((photo) => !selectedRemoveIds.includes(photo.id)));
    setBundleId(pendingBundle.id);
    setRemoveDialogOpen(false);
    setPendingBundle(null);
  }

  function openCrop(photo) {
    setCropPhotoId(photo.id);
    setCropDraft({ ...photo.crop });
    requestAnimationFrame(() => dialogRef.current?.showModal());
  }

  function closeCrop() {
    dialogRef.current?.close();
    setCropPhotoId(null);
    setCropDraft(null);
  }

  function saveCrop() {
    setPhotos((current) => current.map((photo) => (
      photo.id === cropPhotoId
        ? { ...photo, crop: { ...cropDraft }, uploadId: null, uploadStatus: "Ready" }
        : photo
    )));
    closeCrop();
  }

  function removePhoto(photoId) {
    setPhotos((current) => current.filter((photo) => photo.id !== photoId));
  }

  useEffect(() => {
    if (!cropPhotoId || !cropDraft) return;
    const dialog = dialogRef.current;
    const handleKey = (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      const step = event.shiftKey ? 0.1 : 0.02;
      setCropDraft((current) => ({
        ...current,
        x: clamp(current.x + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0), -1, 1),
        y: clamp(current.y + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0), -1, 1)
      }));
    };
    dialog?.addEventListener("keydown", handleKey);
    return () => dialog?.removeEventListener("keydown", handleKey);
  }, [cropPhotoId, cropDraft]);

  useEffect(() => {
    if (!frameRef.current || !cropPhotoId || !cropDraft) return;
    const canvas = frameRef.current;
    const context = canvas.getContext("2d");
    const photo = photos.find((item) => item.id === cropPhotoId);
    if (!photo) return;
    const frameWidth = size.id === "SQUARE_50" ? 600 : 510;
    const frameHeight = size.id === "SQUARE_50" ? 600 : 714;
    canvas.width = frameWidth;
    canvas.height = frameHeight;
  context.fillStyle = crop.background || "#fffaf5";
    context.fillRect(0, 0, frameWidth, frameHeight);
    drawCroppedPhoto(context, { ...photo, crop: cropDraft }, frameWidth, frameHeight);
  }, [cropPhotoId, cropDraft, photos, size]);

  function startPointer(event) {
    if (!cropPhotoId) return;
    dragRef.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function movePointer(event) {
    if (!dragRef.current || !cropDraft) return;
    const dx = event.clientX - dragRef.current.x;
    const dy = event.clientY - dragRef.current.y;
    dragRef.current = { x: event.clientX, y: event.clientY };
    setCropDraft((current) => ({
      ...current,
      x: clamp(current.x + dx / 300, -1, 1),
      y: clamp(current.y + dy / 300, -1, 1)
    }));
  }

  function stopPointer() {
    dragRef.current = null;
  }

  async function exportPhoto(photo) {
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    context.fillStyle = "#fffaf5";
    context.fillRect(0, 0, canvas.width, canvas.height);
    drawCroppedPhoto(context, photo, canvas.width, canvas.height);

    let quality = 0.92;
    let blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    while (blob && blob.size > 10 * 1024 * 1024 && quality > 0.5) {
      quality -= 0.08;
      blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    }
    return blob;
  }

  async function uploadPhoto(photo) {
    const blob = await exportPhoto(photo);
    if (!blob) throw new Error("Could not export the photo.");
    if (blob.size > 10 * 1024 * 1024) throw new Error("The cropped photo is still above 10 MB.");

    const signatureResponse = await fetch("/api/uploads/signature", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder: "happywrap/customer-photos" })
    });
    const signature = await signatureResponse.json();
    if (!signatureResponse.ok) throw new Error(signature.error || "Photo upload is unavailable.");

    const form = new FormData();
    form.append("file", blob, `${photo.id}.jpg`);
    form.append("timestamp", String(signature.timestamp));
    form.append("api_key", signature.apiKey);
    form.append("signature", signature.signature);
    form.append("folder", signature.folder);
    form.append("type", signature.type);

    const uploadResponse = await fetch(`https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`, {
      method: "POST",
      body: form
    });
    const upload = await uploadResponse.json();
    if (!uploadResponse.ok) throw new Error(upload.error?.message || "Photo upload failed.");

    const registerResponse = await fetch("/api/uploads/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicId: upload.public_id })
    });
    const registration = await registerResponse.json();
    if (!registerResponse.ok) throw new Error(registration.error || "Could not register the photo.");
    return registration.uploadId;
  }

  async function addToCart() {
    setError("");
    setStatus("");
    if (!selectedBundle) {
      setError("Choose a bundle.");
      return;
    }
    if (photos.length !== selectedBundle.pieces) {
      setError(`Add exactly ${selectedBundle.pieces} photos.`);
      return;
    }
    if (selectedBundle.price <= 0) {
      setError("This bundle is not available for purchase yet.");
      return;
    }

    setUploading(true);
    const uploadIds = [];
    const updated = [...photos];
    try {
      for (let index = 0; index < updated.length; index += 1) {
        if (updated[index].uploadId) {
          uploadIds.push(updated[index].uploadId);
          continue;
        }
        setStatus(`Uploading photo ${index + 1} of ${updated.length}…`);
        try {
          const uploadId = await uploadPhoto(updated[index]);
          updated[index] = { ...updated[index], uploadId, uploadStatus: "Ready" };
          uploadIds.push(uploadId);
        } catch (photoError) {
          updated[index] = { ...updated[index], uploadStatus: "Failed" };
          setPhotos([...updated]);
          setError(`Photo ${index + 1} failed: ${photoError.message}. You can retry it.`);
          setUploading(false);
          return;
        }
      }

      addItem({
        key: `magnet-bundle:${sizeId}:${selectedBundle.id}:${uploadIds.join("-")}`,
        bundleId: selectedBundle.id,
        uploadIds,
        name: `Custom ${size.name} bundle`,
        quantity: 1,
        price: selectedBundle.price,
        shippingFee: selectedBundle.shippingFee,
        options: { size: size.name, pieces: selectedBundle.pieces, notes: notes.trim() }
      });
      setPhotos(updated);
      setStatus("Bundle uploaded and added to the cart.");
    } finally {
      setUploading(false);
    }
  }

  const remaining = selectedBundle ? selectedBundle.pieces - photos.length : 0;
  const visibleBundles = showAllBundles ? bundles : bundles.slice(0, 6);
  const cropPhoto = photos.find((photo) => photo.id === cropPhotoId);
  const lowResolution = cropPhoto && Math.min(cropPhoto.width, cropPhoto.height) < (size.id === "SQUARE_50" ? 1181 : 1500);

  return (
    <main className="create-page bundle-create">
      <section className="create-heading bundle-heading">
        <p className="eyebrow">Create Your Own Magnets</p>
        <h1>{size.badge}</h1>
      </section>

      <section className="bundle-layout">
        <div className="upload-column">
          <div
            className={dragActive ? "photo-dropzone active" : "photo-dropzone"}
            onDragEnter={(event) => { event.preventDefault(); setDragActive(true); }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={() => setDragActive(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragActive(false);
              addFiles(event.dataTransfer.files);
            }}
          >
            <input
              id="photo-upload"
              type="file"
              disabled={!selectedBundle}
              accept="image/jpeg,image/png,image/heic,image/heif,.heic,.heif"
              multiple
              onChange={(event) => addFiles(event.target.files)}
            />
            <label htmlFor={selectedBundle ? "photo-upload" : undefined}>
              <span className="upload-icon" aria-hidden="true">⇧</span>
              <strong>Upload Photos</strong>
              <small>Click or drag and drop · up to 30 MB each</small>
            </label>
            {selectedBundle && <b className="photo-counter">{photos.length}/{selectedBundle.pieces}</b>}
          </div>
          {photos.length > 0 && (
            <button type="button" className="duplicate-button" onClick={duplicateRemaining}>
              {remaining > 0 ? `Fill remaining ${remaining} with duplicates` : "Duplicate photos"}
            </button>
          )}

          <div className="photo-slots" aria-label="Selected photos">
            {photos.map((photo) => (
              <article className="photo-slot" key={photo.id}>
                <canvas
                  className="photo-thumbnail"
                  ref={(canvas) => {
                    if (!canvas) return;
                    const context = canvas.getContext("2d");
                    canvas.width = 180;
                    canvas.height = size.id === "SQUARE_50" ? 180 : 252;
                    context.fillStyle = "#fffaf5";
                    context.fillRect(0, 0, canvas.width, canvas.height);
                    drawCroppedPhoto(context, photo, canvas.width, canvas.height);
                  }}
                />
                {photo.ready && <span className="ready-mark">✓ Ready</span>}
                {photo.uploadStatus === "Failed" && <span className="failed-mark">Failed</span>}
                <div>
                  <button type="button" onClick={() => openCrop(photo)}>Crop</button>
                  <button type="button" onClick={() => removePhoto(photo.id)}>Remove</button>
                </div>
              </article>
            ))}
            {selectedBundle && Array.from({ length: Math.max(0, selectedBundle.pieces - photos.length) }).map((_, index) => (
              <label className="empty-slot" htmlFor="photo-upload" key={`empty-${index}`}>
                <span aria-hidden="true">+</span>
              </label>
            ))}
          </div>
        </div>

        <aside className="bundle-sidebar">
          <fieldset className="bundle-size-choice">
            <legend>Choose size</legend>
            {SIZE_OPTIONS.map((option) => (
              <label className={sizeId === option.id ? "active" : ""} key={option.id}>
                <input type="radio" name="bundle-size" checked={sizeId === option.id} onChange={() => changeSize(option.id)} />
                <span>{option.name}</span>
              </label>
            ))}
          </fieldset>
          <h2>Select your bundle</h2>
          {bundles.length === 0 ? (
            <p className="form-error">No bundles are available for this size yet.</p>
          ) : (
            <div className="bundle-options">
              {visibleBundles.map((bundle) => (
                <label className={bundleId === bundle.id ? "bundle-option active" : "bundle-option"} key={bundle.id}>
                  <input
                    type="radio"
                    name="bundle"
                    checked={bundleId === bundle.id}
                    onChange={() => chooseBundle(bundle.id)}
                  />
                  <span>
                    <strong>{bundle.pieces} photo bundle</strong>
                    <small>{bundle.shippingFee === 0 ? "Free shipping" : `Shipping ₹${(bundle.shippingFee / 100).toFixed(0)}`}</small>
                  </span>
                  <b>₹{(bundle.price / 100).toFixed(0)}</b>
                </label>
              ))}
              {bundles.length > 6 && (
                <button type="button" className="show-more" onClick={() => setShowAllBundles((value) => !value)}>
                  {showAllBundles ? "Show fewer packs" : `Show ${bundles.length - 6} more packs`}
                </button>
              )}
            </div>
          )}

          <label className="special-instructions">
            Special instructions
            <textarea maxLength="500" value={notes} onChange={(event) => setNotes(event.target.value)} />
            <small>{notes.length}/500</small>
          </label>

          {error && <p className="form-error" role="alert">{error}</p>}
          {status && <p className="cart-message" role="status">{status}</p>}

          <div className="bundle-total">
            <span>Total Price</span>
            <strong>{selectedBundle?.price ? `₹${((selectedBundle.price + (selectedBundle.shippingFee || 0)) / 100).toFixed(0)}` : "—"}</strong>
            <button
              type="button"
              className="button button-primary"
              disabled={uploading || photos.length !== selectedBundle?.pieces || selectedBundle?.price <= 0}
              onClick={addToCart}
            >
              {uploading ? "Uploading…" : "Add to cart"}
            </button>
            <small>Inclusive of GST is shown only when enabled.</small>
          </div>
        </aside>
      </section>

      <dialog ref={dialogRef} className="crop-dialog" onCancel={(event) => { event.preventDefault(); closeCrop(); }}>
        {cropPhoto && cropDraft && (
          <>
            <div className="crop-header">
              <div>
                <p className="eyebrow">Crop photo</p>
                <h2>{cropPhoto.name}</h2>
              </div>
              <button type="button" onClick={closeCrop} aria-label="Close crop dialog">×</button>
            </div>
            <div
              className="crop-move-area"
              onPointerDown={startPointer}
              onPointerMove={movePointer}
              onPointerUp={stopPointer}
              onPointerCancel={stopPointer}
            >
              <canvas ref={frameRef} aria-label="Crop frame" />
            </div>
            {lowResolution && <p className="resolution-warning">Below 300 DPI for this selected size.</p>}
            <div className="crop-controls">
              <label>Move left/right
                <span className="measure-control"><input type="range" min="-1" max="1" step="0.02" value={cropDraft.x} onChange={(event) => setCropDraft({ ...cropDraft, x: Number(event.target.value) })} /><input type="number" min="-1" max="1" step="0.01" value={cropDraft.x} onChange={(event) => setCropDraft({ ...cropDraft, x: clamp(Number(event.target.value), -1, 1) })} /></span>
              </label>
              <label>Move up/down
                <span className="measure-control"><input type="range" min="-1" max="1" step="0.02" value={cropDraft.y} onChange={(event) => setCropDraft({ ...cropDraft, y: Number(event.target.value) })} /><input type="number" min="-1" max="1" step="0.01" value={cropDraft.y} onChange={(event) => setCropDraft({ ...cropDraft, y: clamp(Number(event.target.value), -1, 1) })} /></span>
              </label>
              <label>Zoom
                <span className="measure-control"><input type="range" min="-100" max="300" step="1" value={cropDraft.zoom} onChange={(event) => setCropDraft({ ...cropDraft, zoom: Number(event.target.value) })} /><input type="number" min="-100" max="300" step="1" value={cropDraft.zoom} onChange={(event) => setCropDraft({ ...cropDraft, zoom: clamp(Number(event.target.value), -100, 300) })} /><span>%</span></span>
              </label>
              <label>Rotate
                <span className="measure-control"><input type="range" min="-180" max="180" step="1" value={cropDraft.rotation} onChange={(event) => setCropDraft({ ...cropDraft, rotation: Number(event.target.value) })} /><input type="number" min="-180" max="180" step="1" value={cropDraft.rotation} onChange={(event) => setCropDraft({ ...cropDraft, rotation: clamp(Number(event.target.value), -180, 180) })} /><span>°</span></span>
              </label>
              <label>Background color for zoom out
                <input type="color" value={cropDraft.background || "#fffaf5"} onChange={(event) => setCropDraft({ ...cropDraft, background: event.target.value })} />
              </label>
            </div>
            <div className="crop-actions">
              <button type="button" className="text-link" onClick={() => setCropDraft(defaultCrop())}>Reset</button>
              <button type="button" className="text-link" onClick={closeCrop}>Cancel</button>
              <button type="button" className="button button-primary" onClick={saveCrop}>Save</button>
            </div>
          </>
        )}
      </dialog>

      {removeDialogOpen && pendingBundle && (
        <dialog open className="remove-dialog">
          <h2>Choose photos to remove</h2>
          <p>Keep only {pendingBundle.pieces} photo(s) for this bundle.</p>
          <div className="remove-options">
            {photos.map((photo) => (
              <label key={photo.id}>
                <input
                  type="checkbox"
                  checked={selectedRemoveIds.includes(photo.id)}
                  onChange={(event) => setSelectedRemoveIds((current) => event.target.checked
                    ? [...current, photo.id]
                    : current.filter((id) => id !== photo.id))}
                />
                {photo.name}
              </label>
            ))}
          </div>
          <div className="crop-actions">
            <button type="button" className="text-link" onClick={() => setRemoveDialogOpen(false)}>Cancel</button>
            <button type="button" className="button button-primary" onClick={confirmRemovePhotos}>Remove selected</button>
          </div>
        </dialog>
      )}
    </main>
  );
}
