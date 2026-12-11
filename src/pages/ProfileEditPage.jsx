import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useApp } from "../context/AppContext.jsx";
import { campusOptions } from "../data/campuses.js";
import { capitalizeWords } from "../utils/text.js";

export default function ProfileEditPage() {
  const { profile, updateProfile, notify } = useApp();
  const isDeliveryEdit = useLocation().pathname === "/delivery/edit";
  const [form, setForm] = useState(() => {
    const savedProfile = { ...profile };
    delete savedProfile.hostel;
    if (!campusOptions.includes(savedProfile.college)) savedProfile.college = "";
    return savedProfile;
  });
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  function updateField(key, value) {
    const shouldCapitalize = ["name", "block", "room"].includes(key);
    setForm((current) => ({ ...current, [key]: shouldCapitalize ? capitalizeWords(value) : value }));
    setSaveError("");
  }

  async function submit(event) {
    event.preventDefault();
    if (form.name.trim().length < 2 || !/^[6-9]\d{9}$/.test(form.phone) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email || "") || !campusOptions.includes(form.college) || [form.block, form.room].some((value) => !value.trim())) {
      notify("Add a valid name, email, mobile number, campus and hostel delivery details.");
      return;
    }
    setSaving(true);
    try {
      await updateProfile(form);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2500);
    } catch (error) {
      setSaveError(error.message);
    } finally {
      setSaving(false);
    }
  }

  return <div className="profile-page profile-edit-page">
    <Link to={isDeliveryEdit ? "/checkout" : "/profile"} className="back-link">{isDeliveryEdit ? "← Back to checkout" : "← Back to profile"}</Link>
    <div className="page-title"><div><p className="eyebrow">{isDeliveryEdit ? "DELIVERY SETTINGS" : "PROFILE SETTINGS"}</p><h1>Edit <em>{isDeliveryEdit ? "delivery details." : "profile."}</em></h1><p>Update your details and hostel delivery address.</p></div></div>
    <div className="profile-edit-layout">
      <form id="edit-profile" className="profile-form" onSubmit={submit}>
        <div className="profile-form-heading"><div><p className="eyebrow">EDIT PROFILE</p><h2>Your details</h2></div><span className="local-save">SAVED TO YOUR ACCOUNT</span></div>
        <div className="field-grid">
          <label>Full name<input autoCapitalize="words" value={form.name} required minLength={2} maxLength={60} onChange={(event) => updateField("name", event.target.value)} /></label>
          <label>Phone number<input type="tel" inputMode="numeric" pattern="[6-9][0-9]{9}" value={form.phone} required onChange={(event) => setForm({ ...form, phone: event.target.value.replace(/\D/g, "").slice(0, 10) })} /></label>
          <label>Email<input type="email" value={form.email} required maxLength={100} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
          <label>College / campus<select value={form.college} required onChange={(event) => updateField("college", event.target.value)}><option value="" disabled>Select your campus</option>{campusOptions.map((campus) => <option value={campus} key={campus}>{campus}</option>)}</select></label>
          <label>Hostel type<select value={form.hostelType} onChange={(event) => setForm({ ...form, hostelType: event.target.value })}><option>Boys hostel</option><option>Girls hostel</option><option>Other student housing</option></select></label>
          <label>Block / building<input autoCapitalize="words" value={form.block} required maxLength={30} onChange={(event) => updateField("block", event.target.value)} /></label>
          <label>Room number<input autoCapitalize="words" value={form.room} required maxLength={20} onChange={(event) => updateField("room", event.target.value)} /></label>
        </div>
        {saveError && <p className="login-error" role="alert">{saveError}</p>}
        <div className="profile-form-actions"><button className="primary-button" type="submit" disabled={saving}>{saving ? "Saving..." : saved ? "Saved ✓" : "Save my details"} <span>→</span></button><Link to="/checkout">Continue to checkout</Link></div>
      </form>
    </div>
  </div>;
}
