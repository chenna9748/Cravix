import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context/AppContext.jsx";
import { apiRequest } from "../services/api.js";
import { earningsMoney, summarizeEarnings, summarizeRestaurantSales } from "../utils/earnings.js";
import AdminPayouts from "../components/AdminPayouts.jsx";
import { OrderPagination, useOrderPagination } from "../components/OrderPagination.jsx";

const money = (amount) => `₹${amount.toLocaleString("en-IN")}`;

export default function AdminPage() {
  const { updateAdminRestaurant, deleteAdminRestaurant, createAdminOffer, loadCatalog, notify } = useApp();
  const [overview, setOverview] = useState(null);
  const [pageError, setPageError] = useState("");
  const [newOffer, setNewOffer] = useState({ code: "", title: "", amount: "" });
  const restaurants = overview?.restaurants || [];
  const orders = overview?.orders || [];
  const deliveredOrders = orders.filter((order) => order.status === "delivered");
  const pagination = useOrderPagination(deliveredOrders);
  const students = overview?.students || [];
  const promotions = overview?.offers || [];
  const completedOrders = orders.filter((order) => !["rejected", "cancelled", "pending-payment"].includes(order.status));
  const revenue = completedOrders.reduce((sum, order) => sum + order.total, 0);
  const earnings = summarizeEarnings(orders);
  const refunds = orders.filter((order) => order.paymentStatus === "refund_required");

  async function refreshOverview() {
    const data = await apiRequest("/admin/overview");
    setOverview(data);
    setPageError("");
    return data;
  }

  useEffect(() => {
    let active = true;
    apiRequest("/admin/overview")
      .then((data) => { if (active) setOverview(data); })
      .catch((error) => { if (active) setPageError(error.message); });
    return () => { active = false; };
  }, []);

  async function runAdminAction(action) {
    try {
      await action();
      await refreshOverview();
    } catch (error) {
      setPageError(error.message);
    }
  }

  async function addOffer(event) {
    event.preventDefault();
    const code = newOffer.code.trim().toUpperCase();
    const title = newOffer.title.trim();
    const amount = Number(newOffer.amount);
    if (!/^[A-Z0-9]{4,16}$/.test(code) || !title || !Number.isFinite(amount) || amount < 1 || amount > 9999) {
      notify("Use a 4–16 character coupon code, title and ₹1–₹9,999 discount.");
      return;
    }
    await runAdminAction(async () => {
      await createAdminOffer({ code, title, amount, minimum: 199 });
      setNewOffer({ code: "", title: "", amount: "" });
      notify(`${code} is now available in checkout.`);
    });
  }

  async function changeOffer(code, method, changes) {
    setPageError("");
    await apiRequest(`/admin/offers/${encodeURIComponent(code)}`, { method, body: changes });
    const refreshErrors = [];
    for (const refresh of [loadCatalog, refreshOverview]) {
      try { await refresh(); } catch (error) { refreshErrors.push(error.message); }
    }
    const action = method === "DELETE" ? "deleted" : "updated";
    if (refreshErrors.length) setPageError(`Offer ${action}, but some data could not be refreshed: ${refreshErrors.join(" ")}`);
    else notify(`${code} ${action}.`);
  }

  if (!overview) return <div className="empty-results"><span>ⓘ</span><h2>{pageError ? "Administrator access unavailable." : "Connecting to the admin backend..."}</h2><p>{pageError || "Loading restaurants, students and orders."}</p><Link className="primary-button" to="/">Back to campus</Link></div>;

  return <div className="dashboard-page admin-page">
    <div className="dashboard-header"><div><p className="eyebrow">PLATFORM OWNER · ADMIN DASHBOARD</p><h1>A little look <em>behind the bites.</em></h1><p>Manage campus partners and offers with server-checked administrator access.</p></div><Link className="outline-button" to="/restaurant/dashboard">Restaurant team view →</Link></div>
    {pageError && <p className="login-error" role="alert">{pageError}</p>}
    {!overview.paymentWebhooksConfigured && <p className="login-error" role="alert">Razorpay webhook secret is not configured. Late payments may not be detected for manual refund. Configure the capture webhooks and secret.</p>}
    <div className="stat-grid admin-stats"><div className="stat-card"><span>DELIVERED ORDERS</span><b>{deliveredOrders.length}</b><small>Successfully delivered campus orders</small></div><div className="stat-card"><span>ORDER TOTAL</span><b>{money(revenue)}</b><small>Excludes cancelled / rejected</small></div><div className="stat-card"><span>ACTIVE RESTAURANTS</span><b>{restaurants.filter((restaurant) => restaurant.open).length} / {restaurants.length}</b><small>Currently taking orders</small></div><div className="stat-card"><span>STUDENTS</span><b>{students.length}</b><small>Verified student accounts</small></div></div>
    <section className="dashboard-section"><div className="dashboard-section-heading"><div><p className="eyebrow">DELIVERED ORDERS</p><h2>Earnings overview</h2></div></div>
      <div className="stat-grid"><div className="stat-card"><span>DELIVERED SALES</span><b>{earningsMoney(earnings.sales)}</b></div><div className="stat-card"><span>CASH ON DELIVERY</span><b>{earningsMoney(earnings.cash)}</b></div><div className="stat-card"><span>ONLINE ORDERS</span><b>{earningsMoney(earnings.online)}</b></div><div className="stat-card"><span>PLATFORM COMMISSION · 10%</span><b>{earningsMoney(earnings.commission)}</b></div><div className="stat-card"><span>RESTAURANT NET EARNINGS</span><b>{earningsMoney(earnings.net)}</b></div>{earnings.otherOrders > 0 && <div className="stat-card"><span>OTHER PAYMENT METHODS</span><b>{earningsMoney(earnings.other)}</b></div>}</div>
      <p className="notification-hint">Sales and payment-method totals are customer totals. Restaurant net excludes platform fees; commission is 10% of discounted food. Historical orders retain their original charges and calculation. Estimates are not payouts and exclude payment fees and refunds; cash on delivery is not confirmed payment.</p>
    </section>
    <AdminPayouts />
    {refunds.length > 0 && <section className="dashboard-section"><div className="dashboard-section-heading"><div><p className="eyebrow">ACTION REQUIRED</p><h2>Payments needing manual refund</h2></div></div>
      <p className="payout-note">Verify the payment and arrange the refund in Razorpay. No refund is issued automatically.</p>
      <div className="payout-list">{refunds.map((order) => <div className="payout-row" key={order.id}><div><b>{order.id} · {order.restaurantName}</b><small>Payment ID: {order.razorpayPaymentId || "Unavailable; check Razorpay"}</small></div><b>{money(order.total)}</b></div>)}</div>
    </section>}
    <section className="dashboard-section"><div className="dashboard-section-heading"><div><p className="eyebrow">THE NEIGHBOURHOOD</p><h2>Local restaurant partners</h2></div><span className="notification-hint">Changes are stored in PostgreSQL</span></div>
      <div className="admin-restaurant-list">{restaurants.map((restaurant) => <AdminRestaurantRow key={restaurant.id} restaurant={restaurant} orders={orders} onToggle={() => runAdminAction(() => updateAdminRestaurant(restaurant.id, { open: !restaurant.open }))} onRemove={() => { if (window.confirm(`Remove ${restaurant.name} from the campus directory?`)) runAdminAction(() => deleteAdminRestaurant(restaurant.id)); }} />)}</div>
    </section>
    <section className="dashboard-section"><div className="dashboard-section-heading"><div><p className="eyebrow">ORDER PULSE</p><h2>Recent campus orders</h2></div><span className="notification-hint">{deliveredOrders.length} delivered</span></div>
      {deliveredOrders.length ? <><div className="admin-orders-table" role="region" aria-label="Recent delivered campus orders" tabIndex={0}><div className="admin-table-head"><span>ORDER / STUDENT</span><span>RESTAURANT</span><span>STATUS</span><span>TOTAL</span><span>PAYMENT</span></div>{pagination.visibleOrders.map((order) => <div className="admin-order-row" key={order.id}><span><b>{order.id}</b><small>{order.profile.name} · {order.profile.college}</small></span><span>{order.restaurantName}</span><span className={`status-chip status-${order.status}`}>{order.status.replaceAll("-", " ")}</span><b>{money(order.total)}</b><span>{order.paymentMethod} · {order.paymentStatus === "refund_required" ? "Manual refund required" : order.paymentStatus}</span></div>)}</div><OrderPagination {...pagination} /></> : <div className="dashboard-empty"><p>No delivered orders yet.</p></div>}
    </section>
    <section className="dashboard-section coupon-admin"><div className="dashboard-section-heading"><div><p className="eyebrow">LITTLE TREATS</p><h2>Offers & coupons</h2></div></div><div className="admin-offer-list">{promotions.map((offer) => <AdminOfferRow key={offer.code} offer={offer} onSave={(code, changes) => changeOffer(code, "PATCH", changes)} onDelete={(code) => changeOffer(code, "DELETE")} />)}</div><form className="admin-offer-form" onSubmit={addOffer}><input aria-label="Coupon code" placeholder="COUPON CODE" required pattern="[A-Za-z0-9]{4,16}" value={newOffer.code} onChange={(event) => setNewOffer({ ...newOffer, code: event.target.value.toUpperCase() })} /><input aria-label="Offer title" placeholder="Offer title" required maxLength="80" value={newOffer.title} onChange={(event) => setNewOffer({ ...newOffer, title: event.target.value })} /><input aria-label="Discount amount in rupees" type="number" min="1" max="9999" placeholder="₹ Off" required value={newOffer.amount} onChange={(event) => setNewOffer({ ...newOffer, amount: event.target.value })} /><button type="submit" className="outline-button">Add offer +</button></form></section>
    <section className="dashboard-section"><div className="dashboard-section-heading"><div><p className="eyebrow">STUDENT COMMUNITY</p><h2>Verified students</h2></div></div>{students.length ? <div className="student-list">{students.map((student) => <div className="student-row" key={student.id}><span className="student-avatar">{student.name?.charAt(0) || "S"}</span><div><b>{student.name}</b><small>{student.college} · {student.hostelType} · Block {student.block}, Room {student.room}</small></div><a href={`tel:${student.phone}`}>☎ {student.phone}</a></div>)}</div> : <div className="dashboard-empty"><p>No verified student accounts yet.</p></div>}</section>
  </div>;
}

function AdminOfferRow({ offer, onSave, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState(null);

  function startEditing() {
    setForm({ title: offer.title, discountType: offer.discountType, amount: String(offer.amount), minimum: String(offer.minimum), cap: offer.cap == null ? "" : String(offer.cap) });
    setError("");
    setEditing(true);
  }

  async function save(event) {
    event.preventDefault();
    const changes = {
      title: form.title.trim(),
      discountType: form.discountType,
      amount: Number(form.amount),
      minimum: Number(form.minimum),
      cap: form.discountType === "percent" && form.cap !== "" ? Number(form.cap) : null,
    };
    if (!changes.title || !Number.isInteger(changes.amount) || changes.amount < 1 || changes.amount > (changes.discountType === "percent" ? 100 : 9999)
      || !Number.isInteger(changes.minimum) || changes.minimum < 0 || changes.minimum > 999999
      || (changes.cap !== null && (!Number.isInteger(changes.cap) || changes.cap < 1 || changes.cap > 999999))) {
      setError("Enter valid whole-number discount, minimum and cap values.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave(offer.code, changes);
      setEditing(false);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete offer ${offer.code}? Customers will no longer be able to use it.`)) return;
    setDeleting(true);
    setError("");
    try {
      await onDelete(offer.code);
    } catch (deleteError) {
      setError(deleteError.message);
    } finally {
      setDeleting(false);
    }
  }

  return <div className="admin-offer-row">
    <div className="admin-offer-summary"><span className="coupon-code">{offer.code}</span><div><b>{offer.title}</b><small>{offer.detail}</small></div>
      {!editing && <><button type="button" className="outline-button" aria-label={`Edit ${offer.code}`} disabled={deleting} onClick={startEditing}>Edit</button><button type="button" className="outline-button offer-delete" aria-label={`Delete ${offer.code}`} disabled={deleting} onClick={remove}>{deleting ? "Deleting..." : "Delete"}</button></>}</div>
    {!editing && error && <p className="login-error" role="alert">{error}</p>}
    {editing && <form className="admin-offer-edit" onSubmit={save}>
      <label>Title<input required maxLength="80" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
      <label>Discount type<select value={form.discountType} onChange={(event) => setForm({ ...form, discountType: event.target.value })}><option value="fixed">Fixed amount (₹)</option><option value="percent">Percentage (%)</option></select></label>
      <label>Discount {form.discountType === "percent" ? "(%)" : "(₹)"}<input type="number" required min="1" max={form.discountType === "percent" ? 100 : 9999} step="1" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} /></label>
      <label>Minimum order (₹)<input type="number" required min="0" max="999999" step="1" value={form.minimum} onChange={(event) => setForm({ ...form, minimum: event.target.value })} /></label>
      {form.discountType === "percent" && <label>Maximum discount (₹, optional)<input type="number" min="1" max="999999" step="1" value={form.cap} onChange={(event) => setForm({ ...form, cap: event.target.value })} /></label>}
      {offer.code === "FIRSTBITE" && <small>FIRSTBITE remains limited to first orders.</small>}
      {error && <p className="login-error" role="alert">{error}</p>}
      <div className="admin-offer-edit-actions"><button type="submit" className="outline-button" disabled={saving}>{saving ? "Saving..." : "Save"}</button><button type="button" className="outline-button" disabled={saving} onClick={() => setEditing(false)}>Cancel</button></div>
    </form>}
  </div>;
}

function AdminRestaurantRow({ restaurant, orders, onToggle, onRemove }) {
  const [expanded, setExpanded] = useState(false);
  const [date, setDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  });
  const [year, month, day] = date.split("-").map(Number);
  const sales = expanded && date ? summarizeRestaurantSales(orders, restaurant.id, new Date(year, month - 1, day)) : null;
  const insightsId = `restaurant-insights-${restaurant.id}`;
  return <div>
    <div className="admin-restaurant-row"><img src={restaurant.image} alt="" /><div className="admin-restaurant-main"><div className="admin-restaurant-title"><b>{restaurant.name}</b><button type="button" className="row-action insights-toggle" aria-expanded={expanded} aria-controls={insightsId} onClick={() => setExpanded(!expanded)}>{expanded ? "Hide insights" : "View insights"}</button></div><small>{restaurant.cuisines.join(" · ")} · {restaurant.menu.length} menu items</small></div><span className={restaurant.open ? "open-dot" : "closed-dot"}>{restaurant.open ? "● Open" : "○ Paused"}</span><button type="button" className="row-action" onClick={onToggle}>{restaurant.open ? "Pause" : "Open"}</button><button type="button" className="row-action row-danger" onClick={onRemove}>Remove</button></div>
    {expanded && <div className="admin-restaurant-insights" id={insightsId}>
      <label>Sales date <input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
      {sales ? <div className="admin-insights-stats">{[["Selected day", sales.day], ["Selected week", sales.week], ["Selected month", sales.month], ["All time", sales.total]].map(([label, amount]) => <div key={label}><span>{label}</span><b>{earningsMoney(amount)}</b></div>)}</div> : <p>Select a date to view sales.</p>}
      <p>Delivered restaurant sales after discounts exclude platform fees and include any food GST charged on past orders. Grouped by order date in your local time. Weeks run Monday to Sunday; cash on delivery is not confirmed payment.</p>
    </div>}
  </div>;
}
