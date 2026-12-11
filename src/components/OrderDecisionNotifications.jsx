import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../services/api.js";

export default function OrderDecisionNotifications({ loadOrders }) {
  const [notifications, setNotifications] = useState([]);
  const [error, setError] = useState("");
  const [ackError, setAckError] = useState("");
  const [saving, setSaving] = useState(false);
  const [expired, setExpired] = useState(false);
  const revision = useRef(0);
  const acknowledging = useRef(false);
  const seen = useRef(new Set());
  const current = notifications[0];
  const orderId = current?.orderId;

  useEffect(() => {
    let active = true;
    let loading = false;
    async function refresh() {
      if (loading || acknowledging.current || document.visibilityState !== "visible") return;
      loading = true;
      const requestRevision = revision.current;
      try {
        const result = await apiRequest("/order-decisions");
        if (!active || requestRevision !== revision.current) return;
        setNotifications(result);
        setError("");
        const newDecisions = result.filter((entry) => !seen.current.has(entry.orderId));
        if (newDecisions.length) {
          newDecisions.forEach((entry) => seen.current.add(entry.orderId));
          try { await loadOrders(); }
          catch (err) { if (active) setError(`Could not refresh order status: ${err.message}`); }
        }
      } catch (err) {
        if (active && requestRevision === revision.current) setError(`Could not refresh order notifications: ${err.message}`);
      } finally {
        loading = false;
      }
    }
    refresh();
    const timer = window.setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [loadOrders]);

  const acknowledge = useCallback(async (id) => {
    if (acknowledging.current) return;
    acknowledging.current = true;
    revision.current += 1;
    setExpired(true);
    setSaving(true);
    setAckError("");
    try {
      await apiRequest(`/order-decisions/${encodeURIComponent(id)}/read`, { method: "PATCH" });
      setNotifications((entries) => entries.filter((entry) => entry.orderId !== id));
    } catch (err) {
      setAckError(`Could not mark the order notification as read: ${err.message}`);
    } finally {
      acknowledging.current = false;
      setSaving(false);
    }
  }, []);

  useEffect(() => {
    if (!orderId) return;
    setExpired(false);
    let remaining = 3000;
    let startedAt;
    let timer;
    function onVisibilityChange() {
      if (document.visibilityState === "visible") {
        startedAt = performance.now();
        timer = window.setTimeout(() => acknowledge(orderId), remaining);
      } else if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
        remaining = Math.max(0, remaining - (performance.now() - startedAt));
      }
    }
    onVisibilityChange();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [orderId, acknowledge]);

  return <>
    {current && !expired && <div className="order-decision-toast" role="status" aria-live="polite" aria-atomic="true">
      <strong>Order {current.decision === "accepted" ? "accepted" : "rejected"}</strong>
      <span>{current.restaurantName} · {current.orderId}</span>
      {current.decision === "rejected" && current.paymentStatus === "refund_required" && <span>Manual refund required. Contact the restaurant or support.</span>}
    </div>}
    {ackError && <div className="order-decision-toast" role="alert">{ackError} <button type="button" disabled={saving} onClick={() => acknowledge(orderId)}>Retry</button></div>}
    {error && <div className="toast" role="alert">{error}</div>}
  </>;
}
