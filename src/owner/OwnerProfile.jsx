import { useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { apiRequest } from "../services/api.js";
import { Heading } from "./shared.jsx";

const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
function fields(restaurant) {
  return {
    name: restaurant.name, phone: restaurant.phone || "", email: restaurant.email || "", address: restaurant.address || "",
    location: restaurant.location || "", description: restaurant.description || "", openingTime: restaurant.openingTime || "",
    closingTime: restaurant.closingTime || "", operatingDays: restaurant.operatingDays || [], cuisines: restaurant.cuisines.join(", "),
    shopNumber: restaurant.shopNumber || "", fssaiNumber: restaurant.fssaiNumber || "",
    panNumber: restaurant.panNumber || "", bankAccountHolder: restaurant.bankAccountHolder || "",
    bankAccountNumber: restaurant.bankAccountNumber || "", bankIfsc: restaurant.bankIfsc || "",
  };
}

function OrderSoundSwitch({ orderAlerts }) {
  const pointer = useRef(null);
  const suppressClick = useRef(false);
  const [offset, setOffset] = useState(null);
  const { enabled, activating, enableSound, disableSound } = orderAlerts;

  function setSound(next) {
    if (next !== enabled) {
      if (next) enableSound();
      else disableSound();
    }
  }

  function startDrag(event) {
    if (event.button !== 0) return;
    suppressClick.current = false;
    pointer.current = { x: event.clientX, start: enabled ? 22 : 0, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event) {
    if (!pointer.current) return;
    const distance = event.clientX - pointer.current.x;
    if (Math.abs(distance) >= 8) pointer.current.moved = true;
    if (pointer.current.moved) setOffset(Math.max(0, Math.min(22, pointer.current.start + distance)));
  }

  function endDrag(event) {
    if (!pointer.current) return;
    const distance = event.clientX - pointer.current.x;
    const { start, moved } = pointer.current;
    pointer.current = null;
    setOffset(null);
    if (moved) {
      suppressClick.current = true;
      setSound(start + distance > 11);
    }
  }

  return <div className="owner-sound-control">
    <button className={`owner-sound-switch${enabled ? " is-on" : ""}${offset !== null ? " is-dragging" : ""}`} type="button" role="switch" aria-label="Order sound" aria-checked={enabled} data-order-sound-switch
      onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={() => { pointer.current = null; setOffset(null); }}
      onClick={(event) => { if (suppressClick.current && event.detail !== 0) { suppressClick.current = false; return; } suppressClick.current = false; setSound(!enabled); }}>
      <span className="owner-sound-knob" style={offset === null ? undefined : { transform: `translateX(${offset}px)` }} />
    </button>
    <span><b>{activating ? "Activating..." : enabled ? "On" : "Off"}</b> · {enabled ? "Sound repeats until all pending orders are accepted or rejected." : "Turn on to hear pending order alerts in this browser tab."}</span>
  </div>;
}

export default function OwnerProfile() {
  const { restaurant, mutate, busy, orderAlerts } = useOutletContext();
  const [form, setForm] = useState(() => fields(restaurant));
  const [image, setImage] = useState(null);
  const [fssaiPdf, setFssaiPdf] = useState(null);
  const [fileKey, setFileKey] = useState(0);
  const [pdfKey, setPdfKey] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  async function save(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    const cuisines = form.cuisines.split(",").map((value) => value.trim()).filter(Boolean);
    if (!cuisines.length || cuisines.length > 5 || cuisines.some((value) => value.length > 40)) {
      setError("Enter one to five categories, separated by commas (40 characters each).");
      return;
    }
    if (image && (image.size > 2 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp"].includes(image.type))) {
      setError("Choose a PNG, JPEG or WebP image up to 2 MB.");
      return;
    }
    if (!form.shopNumber.trim()) { setError("Enter the shop number."); return; }
    if (!/^\d{14}$/.test(form.fssaiNumber)) { setError("Enter a valid 14-digit FSSAI number."); return; }
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(form.panNumber.toUpperCase())) { setError("Enter a valid PAN number."); return; }
    if (!form.bankAccountHolder.trim()) { setError("Enter the bank account holder name."); return; }
    if (!/^\d{9,18}$/.test(form.bankAccountNumber)) { setError("Enter a valid 9-18 digit bank account number."); return; }
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(form.bankIfsc.toUpperCase())) { setError("Enter a valid IFSC code."); return; }
    if (fssaiPdf && (fssaiPdf.size > 5 * 1024 * 1024 || fssaiPdf.type !== "application/pdf")) {
      setError("Choose a PDF file up to 5 MB.");
      return;
    }
    try {
      await mutate(async () => {
        await apiRequest(`/staff/restaurants/${encodeURIComponent(restaurant.id)}/profile`, {
          method: "PUT",
          body: {
            ...form,
            panNumber: form.panNumber.toUpperCase(),
            bankIfsc: form.bankIfsc.toUpperCase(),
            cuisines,
          },
        });
        if (image) {
          try { await apiRequest(`/staff/restaurants/${encodeURIComponent(restaurant.id)}/image`, { method: "POST", body: image, raw: true }); }
          catch (err) { throw new Error(`Profile saved, but image upload failed: ${err.message}. Retry the image upload.`); }
        }
        if (fssaiPdf) {
          try { await apiRequest(`/staff/restaurants/${encodeURIComponent(restaurant.id)}/fssai`, { method: "POST", body: fssaiPdf, raw: true }); }
          catch (err) { throw new Error(`Profile saved, but FSSAI PDF upload failed: ${err.message}. Retry the PDF upload.`); }
        }
      }, true);
      setImage(null);
      setFssaiPdf(null);
      setFileKey((key) => key + 1);
      setPdfKey((key) => key + 1);
      setMessage("Restaurant settings saved.");
    } catch (err) { setError(err.message); }
  }
  function cancel() {
    setForm(fields(restaurant)); setImage(null); setFssaiPdf(null); setFileKey((key) => key + 1); setPdfKey((key) => key + 1); setError(""); setMessage("");
  }
  async function viewFssai() {
    setError("");
    try {
      const { getCurrentFirebaseUser } = await import("../services/firebase.js");
      const user = getCurrentFirebaseUser();
      const token = await user?.getIdToken();
      const response = await fetch(`/api/staff/restaurants/${encodeURIComponent(restaurant.id)}/fssai`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) throw new Error("FSSAI PDF could not be opened.");
      const url = URL.createObjectURL(await response.blob());
      window.open(url, "_blank", "noopener,noreferrer");
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) { setError(err.message); }
  }
  return <>
    <Heading title="Restaurant settings" description="Keep your restaurant details accurate for your customers." />
    <section className="owner-panel">
      <div className="owner-section-head"><h2>Order sound</h2></div>
      <OrderSoundSwitch orderAlerts={orderAlerts} />
      {orderAlerts.enabled && !orderAlerts.ready && <button className="owner-button secondary" type="button" data-order-sound-switch disabled={orderAlerts.activating} onClick={() => orderAlerts.activateSound(true, true)}>{orderAlerts.activating ? "Activating sound..." : "Activate browser sound"}</button>}
      <p className="owner-hint">Sound is on by default. This browser remembers your choice; it may require a tap before audio can play.</p>
    </section>
    <section className="owner-panel"><form onSubmit={save} className="owner-form owner-profile-form">
      {restaurant.image && <img className="owner-profile-image" src={restaurant.image} alt={`${restaurant.name} restaurant`} />}
      <p>Campus served: <strong>{restaurant.campus}</strong></p>
      <label>Restaurant image (PNG, JPEG or WebP; up to 2 MB)<input key={fileKey} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setImage(e.target.files[0] || null)} /></label>
      <label>Restaurant name<input required minLength={2} maxLength={70} value={form.name} onChange={(e) => update("name", e.target.value)} /></label>
      <label>Phone<input type="tel" maxLength={30} value={form.phone} onChange={(e) => update("phone", e.target.value)} /></label>
      <label>Email<input type="email" maxLength={100} value={form.email} onChange={(e) => update("email", e.target.value)} /></label>
      <label>Address<textarea maxLength={300} value={form.address} onChange={(e) => update("address", e.target.value)} /></label>
      <label>Location<input maxLength={150} value={form.location} onChange={(e) => update("location", e.target.value)} /></label>
      <label>Description<textarea maxLength={500} value={form.description} onChange={(e) => update("description", e.target.value)} /></label>
      <label>Opening time<input type="time" value={form.openingTime} onChange={(e) => update("openingTime", e.target.value)} /></label>
      <label>Closing time<input type="time" value={form.closingTime} onChange={(e) => update("closingTime", e.target.value)} /></label>
      <fieldset><legend>Operating days</legend><div className="owner-days">{days.map((day) => <label key={day}><input type="checkbox" checked={form.operatingDays.includes(day)} onChange={(e) => update("operatingDays", e.target.checked ? [...form.operatingDays, day] : form.operatingDays.filter((entry) => entry !== day))} />{day}</label>)}</div></fieldset>
      <label>Restaurant categories (comma separated)<input required value={form.cuisines} onChange={(e) => update("cuisines", e.target.value)} /></label>
      <fieldset>
        <legend>Business and verification details</legend>
        <div className="owner-profile-details">
          <label>Shop number / unit number<input required maxLength={100} value={form.shopNumber} onChange={(e) => update("shopNumber", e.target.value)} /></label>
          <label>FSSAI licence number<input required inputMode="numeric" pattern="[0-9]{14}" maxLength={14} value={form.fssaiNumber} onChange={(e) => update("fssaiNumber", e.target.value.replace(/\D/g, "").slice(0, 14))} /></label>
          <label>PAN number<input required pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]{1}" maxLength={10} value={form.panNumber} onChange={(e) => update("panNumber", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10))} /></label>
          <label>FSSAI PDF (PDF; up to 5 MB)<input key={pdfKey} type="file" accept="application/pdf,.pdf" onChange={(e) => setFssaiPdf(e.target.files[0] || null)} /></label>
          {restaurant.fssaiDocumentName && <button type="button" className="owner-document-link" onClick={viewFssai}>View uploaded FSSAI PDF</button>}
        </div>
      </fieldset>
      <fieldset>
        <legend>Settlement bank details</legend>
        <div className="owner-profile-details">
          <label>Account holder name<input required minLength={2} maxLength={100} value={form.bankAccountHolder} onChange={(e) => update("bankAccountHolder", e.target.value)} /></label>
          <label>Bank account number<input required inputMode="numeric" pattern="[0-9]{9,18}" minLength={9} maxLength={18} value={form.bankAccountNumber} onChange={(e) => update("bankAccountNumber", e.target.value.replace(/\D/g, ""))} /></label>
          <label>IFSC code<input required pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" maxLength={11} value={form.bankIfsc} onChange={(e) => update("bankIfsc", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11))} /></label>
        </div>
        <p className="owner-hint">Bank and PAN details are restricted to assigned restaurant staff and are not displayed to customers.</p>
      </fieldset>
      {error && <p className="owner-alert" role="alert">{error}</p>}{message && <p role="status">{message}</p>}
      <div className="owner-actions"><button className="owner-button" disabled={busy}>Save changes</button><button type="button" className="owner-button secondary" disabled={busy} onClick={cancel}>Cancel</button></div>
    </form></section>
  </>;
}
