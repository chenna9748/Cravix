import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { useApp } from "../context/AppContext.jsx";
import { apiRequest } from "../services/api.js";
import OwnerOrderAlerts, { useOwnerOrderAlerts } from "./OwnerOrderAlerts.jsx";
import "./owner.css";

const links = [
  ["dashboard", "Overview"], ["orders", "Orders"], ["menu", "Menu"],
  ["history", "Order history"], ["earnings", "Earnings"], ["payouts", "Payout requests"], ["profile", "Settings"],
];

export default function OwnerLayout() {
  const { logout, loadCatalog, profile, access } = useApp();
  const [data, setData] = useState(null);
  const [selectedId, setSelectedId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const requestRevision = useRef(0);
  const orderAlerts = useOwnerOrderAlerts(data?.orders, profile.id);

  const reload = useCallback(async () => {
    const revision = ++requestRevision.current;
    const result = await apiRequest("/staff/overview");
    if (revision !== requestRevision.current) return;
    setData(result);
    setSelectedId((id) => result.restaurants.some((restaurant) => restaurant.id === id) ? id : result.restaurants[0]?.id || "");
    setError("");
  }, []);

  useEffect(() => {
    let active = true;
    let loading = false;
    async function refresh() {
      if (loading) return;
      loading = true;
      const revision = ++requestRevision.current;
      try {
        const result = await apiRequest("/staff/overview");
        if (!active || revision !== requestRevision.current) return;
        setData(result);
        setSelectedId((id) => result.restaurants.some((restaurant) => restaurant.id === id) ? id : result.restaurants[0]?.id || "");
        setError("");
      } catch (err) {
        if (active && revision === requestRevision.current) {
          if (err.status === 403 || err.status === 401) setData(null);
          setError(err.message);
        }
      } finally {
        loading = false;
      }
    }
    refresh();
    const timer = window.setInterval(refresh, 5000);
    const refreshVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", refreshVisible);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", refreshVisible); };
  }, []);

  async function mutate(action, refreshCatalog = false) {
    setBusy(true);
    setError("");
    try {
      const result = await action();
      await reload();
      if (refreshCatalog) await loadCatalog();
      return result;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setBusy(false);
    }
  }

  async function changeOrderStatus(order, next) {
    try { await mutate(() => apiRequest(`/staff/orders/${encodeURIComponent(order.id)}/status`, { method: "PATCH", body: { status: next } })); } catch { /* displayed by workspace */ }
  }

  async function settleCODPayment(order) {
    try { await mutate(() => apiRequest(`/staff/orders/${encodeURIComponent(order.id)}/settle-cod`, { method: "PATCH" })); } catch { /* displayed by workspace */ }
  }

  const restaurant = data?.restaurants.find((entry) => entry.id === selectedId);
  const orders = data?.orders.filter((order) => order.restaurantId === selectedId) || [];
  return <div className="owner-shell">
    <aside className="owner-sidebar">
      <Link to="/restaurant/dashboard" className="owner-logo"><span className="brand-icon"><img src="/cravix-logo.jpeg" alt="" /></span><span>Cravixe<small>RESTAURANT PARTNER</small></span></Link>
      <nav className="owner-nav" aria-label="Restaurant navigation">{links.map(([path, label]) => <NavLink key={path} to={`/restaurant/${path}`}>{label}</NavLink>)}</nav>
      <div className="owner-sidebar-bottom"><Link to="/restaurants">Customer view ↗</Link><button type="button" onClick={logout}>Sign out</button>{access.admin && <Link to="/admin">Admin dashboard ↗</Link>}</div>
    </aside>
    <div className="owner-content">
      <header className="owner-topbar"><div><strong>Restaurant workspace</strong><small>Orders refresh every 5 seconds</small></div>
        {data?.restaurants.length > 0 && <label>Restaurant <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>{data.restaurants.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>}
      </header>
      <main className="owner-main">
        <OwnerOrderAlerts orderAlerts={orderAlerts} selectRestaurant={setSelectedId} />
        {error && <div className="owner-alert" role="alert">{error} <button type="button" onClick={() => reload().catch((err) => setError(err.message))}>Retry</button></div>}
        {!data ? <div className="owner-empty" role="status">{error ? "Unable to load restaurant data." : "Loading your restaurant..."}</div>
          : !restaurant ? <div className="owner-empty">No active restaurant is assigned to this account. Contact an administrator.</div>
            : <Outlet key={selectedId} context={{ restaurant, orders, reload, mutate, busy, changeOrderStatus, settleCODPayment, orderAlerts }} />}
      </main>
    </div>
  </div>;
}
