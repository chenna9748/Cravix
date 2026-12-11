import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context/AppContext.jsx";
import { apiRequest } from "../services/api.js";

const nextStatus = {
  placed: "accepted",
  accepted: "preparing",
  preparing: "ready",
  ready: "out-for-delivery",
  "out-for-delivery": "delivered",
};
const nextLabel = {
  placed: "Accept order",
  accepted: "Start preparing",
  preparing: "Mark food ready",
  ready: "Send with delivery team",
  "out-for-delivery": "Mark delivered",
};
const money = (amount) => `₹${amount.toLocaleString("en-IN")}`;

export default function StaffPage() {
  const { updateStaffRestaurant, updateStaffMenuItem, updateOrderStatus, notify, access } = useApp();
  const [overview, setOverview] = useState(null);
  const [selectedId, setSelectedId] = useState("");
  const [prices, setPrices] = useState({});
  const [pageError, setPageError] = useState("");

  async function reload() {
    const data = await apiRequest("/staff/overview");
    setOverview(data);
    setSelectedId((current) => data.restaurants.some((entry) => entry.id === current) ? current : data.restaurants[0]?.id || "");
    return data;
  }

  useEffect(() => {
    let active = true;
    apiRequest("/staff/overview")
      .then((data) => {
        if (!active) return;
        setOverview(data);
        setSelectedId(data.restaurants[0]?.id || "");
      })
      .catch((error) => {
        if (!active) return;
        setPageError(error.message);
      });
    return () => { active = false; };
  }, []);

  const restaurant = overview?.restaurants.find((entry) => entry.id === selectedId);
  const todayKey = new Date().toDateString();

  async function changeStatus(order, status) {
    if (status === "rejected" && !window.confirm(order.paymentStatus === "paid" && order.total > 0
      ? "Rejecting this paid order does not issue a refund. You must arrange a manual refund. Continue?"
      : `Reject order ${order.id}?`)) return;
    try {
      await updateOrderStatus(order.id, status, true);
      await reload();
      if (status === "accepted") notify(`Order ${order.id} accepted.`);
    } catch (error) {
      setPageError(error.message);
    }
  }

  async function saveItem(item, changes) {
    try {
      await updateStaffMenuItem(item.id, changes);
      await reload();
      setPageError("");
    } catch (error) {
      setPageError(error.message);
    }
  }

  async function toggleRestaurant() {
    try {
      await updateStaffRestaurant(restaurant.id, { open: !restaurant.open });
      await reload();
      setPageError("");
    } catch (error) {
      setPageError(error.message);
    }
  }

  if (!overview) return <div className="empty-results"><span>ⓘ</span><h2>{pageError ? "Staff access unavailable." : "Connecting to your restaurant..."}</h2><p>{pageError || "Loading your assigned kitchen and orders."}</p></div>;
  if (!restaurant) return <div className="empty-results"><h2>No restaurant is assigned to this account.</h2><p>Ask a platform administrator to connect your verified account with a restaurant.</p><Link className="primary-button" to="/">Back to campus</Link></div>;

  const currentRestaurant = restaurant;
  const assignedRestaurants = overview.restaurants;
  const staffOrders = overview.orders;
  const selectedOrders = staffOrders.filter((order) => order.restaurantId === selectedId);
  const currentTodayOrders = selectedOrders.filter((order) => new Date(order.createdAt).toDateString() === todayKey);
  const currentLiveOrders = selectedOrders.filter((order) => !["delivered", "rejected", "cancelled"].includes(order.status));
  const currentRevenue = currentTodayOrders.filter((order) => !["rejected", "cancelled"].includes(order.status)).reduce((sum, order) => sum + order.total, 0);

  return <div className="dashboard-page">
    <div className="dashboard-header"><div><p className="eyebrow">RESTAURANT TEAM · SECURE DASHBOARD</p><h1>Good to see you, <em>{currentRestaurant.name}.</em></h1><p>Manage orders, menu availability and kitchen status for your assigned restaurant.</p></div><div className="dashboard-shortcuts">{access.admin && <Link to="/admin">Platform admin →</Link>}<label>YOUR RESTAURANT<select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>{assignedRestaurants.map((entry) => <option value={entry.id} key={entry.id}>{entry.name}</option>)}</select></label></div></div>
    {pageError && <p className="login-error" role="alert">{pageError}</p>}
    <div className="stat-grid"><div className="stat-card"><span>LIVE ORDERS</span><b>{currentLiveOrders.length.toString().padStart(2, "0")}</b><small>Need your attention</small></div><div className="stat-card"><span>ORDERS TODAY</span><b>{currentTodayOrders.length.toString().padStart(2, "0")}</b><small>Since midnight</small></div><div className="stat-card"><span>TODAY'S REVENUE</span><b>{money(currentRevenue)}</b><small>Confirmed order totals</small></div><div className="stat-card"><span>KITCHEN STATUS</span><button className={`open-toggle${currentRestaurant.open ? " is-open" : ""}`} type="button" aria-pressed={currentRestaurant.open} onClick={toggleRestaurant}><i />{currentRestaurant.open ? "Taking orders" : "Paused"}<span>↔</span></button><small>Update availability</small></div></div>
    <section className="dashboard-section"><div className="dashboard-section-heading"><div><p className="eyebrow">YOUR KITCHEN, YOUR CALL</p><h2>Incoming orders <span className="live-indicator">●</span></h2></div><span className="notification-hint">Only orders for your assigned restaurant are shown</span></div>
      {currentLiveOrders.length ? <div className="incoming-orders">{currentLiveOrders.map((order) => <article className={`incoming-order${order.status === "placed" ? " incoming-new" : ""}`} key={order.id}><div className="incoming-order-top"><div><span className="order-id">{order.id}</span>{order.status === "placed" && <span className="new-order-label">NEW ORDER</span>}</div><span className={`status-chip status-${order.status}`}>{order.status.replaceAll("-", " ")}</span></div><div className="student-delivery"><div className="delivery-person-icon">⌖</div><div><b>{order.profile.name}</b><span>{order.profile.college} · {order.profile.hostelType}, Block {order.profile.block}, Room {order.profile.room}</span><a href={`tel:${order.profile.phone}`}>☎ {order.profile.phone}</a></div></div><div className="incoming-items">{order.items.map(({ item, quantity }) => <div key={item.id}><span>{quantity} × {item.name}</span><b>{money(item.price * quantity)}</b></div>)}</div>{order.instructions && <div className="kitchen-instruction"><b>NOTE FROM STUDENT</b><span>{order.instructions}</span></div>}<div className="incoming-order-bottom"><div><small>PAYMENT · {order.paymentMethod} · {order.paymentStatus}</small><b>{money(order.total)}</b></div><div className="order-actions">{order.status === "placed" && <button className="reject-button" onClick={() => changeStatus(order, "rejected")}>Reject</button>}{nextStatus[order.status] && <button className="primary-button" onClick={() => changeStatus(order, nextStatus[order.status])}>{nextLabel[order.status]} <span>→</span></button>}</div></div></article>)}</div> : <div className="dashboard-empty"><span>✦</span><h3>No new orders. Enjoy the quiet.</h3><p>New paid and cash-on-delivery orders for this restaurant will show up here.</p></div>}
    </section>
    <section className="dashboard-section menu-manage-section"><div className="dashboard-section-heading"><div><p className="eyebrow">YOUR MENU</p><h2>Keep it up to date.</h2></div><span className="notification-hint">Price and availability changes are saved to the backend</span></div><div className="manage-menu-list">{currentRestaurant.menu.map((item) => <div className="manage-menu-row" key={item.id}><span className={`diet-dot ${item.veg ? "veg" : "nonveg"}`} /><div className="manage-menu-copy"><b>{item.name}</b><small>{item.category}</small></div><label className="price-input">₹<input type="number" min="1" max="9999" value={prices[item.id] ?? item.price} onChange={(event) => setPrices({ ...prices, [item.id]: event.target.value })} aria-label={`Price for ${item.name}`} /></label><button className={`availability-toggle${item.available ? " available" : ""}`} type="button" aria-pressed={item.available} onClick={() => saveItem(item, { available: !item.available })}>{item.available ? "Available" : "Sold out"}</button><button className="save-price-button" type="button" onClick={() => { const price = Number(prices[item.id]); if (!Number.isFinite(price) || price < 1 || price > 9999) { notify("Enter a price between ₹1 and ₹9,999."); return; } saveItem(item, { price }); }}>Save price</button></div>)}</div></section>
  </div>;
}
