import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { apiRequest } from "../services/api.js";
import { Heading, money } from "./shared.jsx";

const blank = { name: "", description: "", price: "", category: "", veg: true, preparationMinutes: "" };

export default function OwnerMenu() {
  const { restaurant, mutate, busy } = useOutletContext();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [form, setForm] = useState(null);
  const [editing, setEditing] = useState(null);
  const [image, setImage] = useState(null);
  const [formError, setFormError] = useState("");
  const categories = [...new Set(restaurant.menu.map((item) => item.category))].sort();
  const items = restaurant.menu.filter((item) => (!category || item.category === category) && `${item.name} ${item.description}`.toLowerCase().includes(query.toLowerCase()));
  function open(item) {
    setEditing(item);
    setForm(item ? { ...item, preparationMinutes: item.preparationMinutes ?? "" } : { ...blank });
    setImage(null);
    setFormError("");
  }
  async function save(event) {
    event.preventDefault();
    const price = Number(form.price);
    const preparationMinutes = form.preparationMinutes === "" ? null : Number(form.preparationMinutes);
    if (!Number.isInteger(price) || price < 1 || price > 9999 || (preparationMinutes !== null && (!Number.isInteger(preparationMinutes) || preparationMinutes < 1 || preparationMinutes > 600))) {
      setFormError("Enter a whole-rupee price from 1 to 9999 and preparation time from 1 to 600 minutes.");
      return;
    }
    if (image && (image.size > 2 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp"].includes(image.type))) {
      setFormError("Choose a PNG, JPEG or WebP image up to 2 MB.");
      return;
    }
    const body = { name: form.name, description: form.description, price, category: form.category, veg: form.veg, preparationMinutes };
    try {
      await mutate(async () => {
        const item = await apiRequest(editing ? `/staff/menu/${encodeURIComponent(editing.id)}` : `/staff/restaurants/${encodeURIComponent(restaurant.id)}/menu`, { method: editing ? "PUT" : "POST", body });
        setEditing(item);
        if (image) {
          try { await apiRequest(`/staff/menu/${encodeURIComponent(item.id)}/image`, { method: "POST", body: image, raw: true }); }
          catch (error) {
            setEditing(item);
            throw new Error(`Item saved, but image upload failed: ${error.message}. Retry the image upload.`);
          }
        }
      }, true);
      setForm(null);
    } catch (error) { setFormError(error.message); }
  }
  async function remove(item) {
    if (!window.confirm(`Delete ${item.name}? Existing orders will retain their item details.`)) return;
    try { await mutate(() => apiRequest(`/staff/menu/${encodeURIComponent(item.id)}`, { method: "DELETE" }), true); } catch { /* displayed by workspace */ }
  }
  async function toggle(item) {
    try { await mutate(() => apiRequest(`/staff/menu/${encodeURIComponent(item.id)}`, { method: "PATCH", body: { available: !item.available } }), true); } catch { /* displayed by workspace */ }
  }
  return <>
    <Heading title="Menu management" description="Update your dishes, pricing and availability."><button className="owner-button" onClick={() => open(null)}>+ Add item</button></Heading>
    <section className="owner-panel"><div className="owner-filters"><label>Search items<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search menu" /></label><label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{categories.map((entry) => <option key={entry}>{entry}</option>)}</select></label></div>
      {items.length ? <div className="owner-table-wrap"><table className="owner-table"><thead><tr><th>Item</th><th>Category</th><th>Price</th><th>Availability</th><th>Actions</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td><b>{item.name}</b><small>{item.veg ? "Vegetarian" : "Non-vegetarian"}{item.preparationMinutes ? ` · ${item.preparationMinutes} min` : ""}</small></td><td>{item.category}</td><td>{money(item.price)}</td><td><button className="owner-button secondary" aria-pressed={item.available} disabled={busy} onClick={() => toggle(item)}>{item.available ? "Available" : "Unavailable"}</button></td><td><div className="owner-actions"><button className="owner-button secondary" onClick={() => open(item)}>Edit</button><button className="owner-button secondary" disabled={busy} onClick={() => remove(item)}>Delete</button></div></td></tr>)}</tbody></table></div> : <div className="owner-empty">No menu items match your filters.</div>}
    </section>
    {form && <div className="owner-modal-backdrop"><section className="owner-modal" role="dialog" aria-modal="true" aria-labelledby="menu-form-title"><h2 id="menu-form-title">{editing ? "Edit item" : "Add menu item"}</h2><form onSubmit={save} className="owner-form">
      <label>Name<input required maxLength={70} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
      <label>Description<textarea maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
      <label>Price (₹)<input type="number" min="1" max="9999" step="1" required value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></label>
      <label>Category<input required maxLength={40} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></label>
      <label>Preparation time (minutes, optional)<input type="number" min="1" max="600" step="1" value={form.preparationMinutes} onChange={(e) => setForm({ ...form, preparationMinutes: e.target.value })} /></label>
      <label>Diet<select value={form.veg ? "veg" : "nonveg"} onChange={(e) => setForm({ ...form, veg: e.target.value === "veg" })}><option value="veg">Vegetarian</option><option value="nonveg">Non-vegetarian</option></select></label>
      <label>Food image (PNG, JPEG or WebP; up to 2 MB)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setImage(e.target.files[0] || null)} /></label>
      {formError && <p className="owner-alert" role="alert">{formError}</p>}
      <div className="owner-actions"><button className="owner-button" type="submit" disabled={busy}>Save item</button><button className="owner-button secondary" type="button" disabled={busy} onClick={() => setForm(null)}>Cancel</button></div>
    </form></section></div>}
  </>;
}
