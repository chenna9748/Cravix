import { Link, useOutletContext } from "react-router-dom";
import { apiRequest } from "../services/api.js";
import { Heading, OrderTable, isFinished, money, today } from "./shared.jsx";
import { restaurantSalesPaise } from "../utils/earnings.js";

export default function OwnerDashboard() {
  const { restaurant, orders, mutate, busy, changeOrderStatus } = useOutletContext();
  const todays = orders.filter((order) => today(order.createdAt));
  const completed = todays.filter((order) => order.status === "delivered");
  const popular = new Map();
  orders.filter((order) => order.status === "delivered").forEach((order) => order.items.forEach(({ item, quantity }) => {
    const previous = popular.get(item.id) || { name: item.name, quantity: 0 };
    popular.set(item.id, { ...previous, quantity: previous.quantity + quantity });
  }));
  const stats = [
    ["Orders today", todays.length], ["Today's sales", money(completed.reduce((sum, order) => sum + restaurantSalesPaise(order), 0) / 100)],
    ["Pending", orders.filter((order) => order.status === "placed").length], ["Preparing", orders.filter((order) => order.status === "preparing").length],
    ["Delivered today", completed.length], ["Cancelled today", todays.filter((order) => ["rejected", "cancelled"].includes(order.status)).length],
  ];
  async function toggle() {
    if (!window.confirm(`${restaurant.open ? "Close" : "Open"} ${restaurant.name} for orders?`)) return;
    try { await mutate(() => apiRequest(`/staff/restaurants/${encodeURIComponent(restaurant.id)}`, { method: "PATCH", body: { open: !restaurant.open } }), true); } catch { /* displayed by workspace */ }
  }
  return <>
    <Heading title={`Welcome, ${restaurant.name}`} description="A clear view of your kitchen and today's activity.">
      <button className="owner-button secondary" type="button" disabled={busy} onClick={toggle}><span className={restaurant.open ? "owner-open" : "owner-closed"}>● {restaurant.open ? "OPEN" : "CLOSED"}</span> · Change</button>
    </Heading>
    <div className="owner-stats">{stats.map(([label, value]) => <div className="owner-stat" key={label}><span>{label}</span><b>{value}</b></div>)}</div>
    <p className="owner-hint">Sales exclude platform fees and include any food GST charged on past orders. Cash on delivery is not a confirmed payout.</p>
    <section className="owner-panel"><div className="owner-section-head"><h2>Manage orders</h2><Link to="/restaurant/orders">Search and filter orders →</Link></div><OrderTable orders={orders} actions decisions onStatus={changeOrderStatus} busy={busy} /></section>
    <section className="owner-panel"><div className="owner-section-head"><h2>Popular food items</h2><span>From delivered orders</span></div>
      {[...popular.values()].length ? <div className="owner-popular">{[...popular.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5).map((item) => <div key={item.name}><b>{item.name}</b><span>{item.quantity} ordered</span></div>)}</div> : <div className="owner-empty">Popular items will appear after delivered orders.</div>}
    </section>
    {orders.some((order) => !isFinished(order)) && <p className="owner-hint">Open orders are available in the Orders tab.</p>}
  </>;
}
