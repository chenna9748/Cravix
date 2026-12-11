import { Link } from "react-router-dom";
import { OrderPagination, useOrderPagination } from "../components/OrderPagination.jsx";

export const money = (amount) => `₹${Number(amount).toLocaleString("en-IN")}`;
export const dateTime = (value) => new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
export const statusLabel = (status) => ({
  placed: "Pending", accepted: "Accepted", preparing: "Preparing", ready: "Ready for pickup",
  "out-for-delivery": "Out for delivery", delivered: "Delivered", rejected: "Rejected", cancelled: "Cancelled",
})[status] || status;
export const isFinished = (order) => ["delivered", "rejected", "cancelled"].includes(order.status);
export const today = (value) => new Date(value).toDateString() === new Date().toDateString();

export function Badge({ status }) {
  return <span className={`owner-badge owner-status-${status}`}>{statusLabel(status)}</span>;
}

export function Heading({ title, description, children }) {
  return <div className="owner-heading"><div><p className="eyebrow">YOUR RESTAURANT</p><h1>{title}</h1><p>{description}</p></div>{children}</div>;
}

export function OrderTable({ orders, actions = false, decisions = false, onStatus, onSettleCOD, busy }) {
  const pagination = useOrderPagination(orders);
  const next = { accepted: ["preparing", "Start preparing"], preparing: ["ready", "Mark ready"], ready: ["delivered", "Delivered"], "out-for-delivery": ["delivered", "Delivered"] };
  if (!orders.length) return <div className="owner-empty">No orders match your filters.</div>;
  return <><div className="owner-table-wrap"><table className="owner-table"><thead><tr><th>Order / time</th><th>Customer &amp; items</th><th>Amount / payment</th><th>Status</th>{actions && <th>Actions</th>}</tr></thead><tbody>
    {pagination.visibleOrders.map((order) => {
      const phone = (order.profile.phone || "").replace(/\D/g, "");
      const canCall = /^(?:91)?[6-9]\d{9}$/.test(phone);
      const isCOD = order.paymentMethod === "Cash on delivery";
      return <tr key={order.id}><td><b>{order.id}</b><small>{dateTime(order.createdAt)}</small></td>
      <td><div className="owner-customer-contact"><b>{order.profile.name}</b>
        {(actions || decisions) && (canCall
          ? <a href={`tel:+91${phone.slice(-10)}`} aria-label={`Call customer for order ${order.id}`}>Call customer</a>
          : <span>Phone unavailable</span>)}
      </div><small>{order.items.map(({ item, quantity }) => `${quantity} × ${item.name} (${money(item.price)} each)`).join(", ")}</small>
        <details><summary>Order details</summary><p>{order.profile.phone} · {order.profile.hostelType}, {order.profile.block}, {order.profile.room}</p><p>Note: {order.instructions || "None"}</p><p>Subtotal {money(order.subtotal)} · Discount {money(order.discount)}</p></details></td>
      <td><b>{money(order.total)}</b><small>{order.paymentMethod} · {order.codSettled ? "✓ Payment settled" : order.paymentStatus === "refund_required" ? "Manual refund required" : order.paymentStatus}</small></td>
      <td><div className="owner-order-status"><Badge status={order.status} />
        {decisions && order.status === "placed" && <div className="owner-actions">
          <button type="button" className="owner-button" aria-label={`Accept order ${order.id}`} disabled={busy} onClick={() => onStatus(order, "accepted")}>Accept</button>
          <button type="button" className="owner-button secondary" aria-label={`Reject order ${order.id}`} disabled={busy} onClick={() => onStatus(order, "rejected")}>Reject</button>
        </div>}
        {decisions && order.status === "placed" && order.paymentStatus === "paid" && order.total > 0 && <small className="owner-hint">Rejecting this paid order does not issue a refund. Arrange a manual refund.</small>}
        {actions && !decisions && order.status === "placed" && <Link to="/restaurant/dashboard" className="owner-hint">Respond on overview</Link>}
        {actions && isCOD && order.status === "delivered" && !order.codSettled && onSettleCOD && <div className="owner-actions"><button type="button" className="owner-button" aria-label={`Settle payment for order ${order.id}`} disabled={busy} onClick={() => onSettleCOD(order)}>Settle payment</button></div>}
        {actions && isCOD && order.codSettled && <small className="owner-hint">Payment settled ✓</small>}
      </div></td>
      {actions && <td><div className="owner-actions">{next[order.status] && <button type="button" className="owner-button" disabled={busy} onClick={() => onStatus(order, next[order.status][0])}>{next[order.status][1]}</button>}</div></td>}</tr>;
    })}
  </tbody></table></div>
    <OrderPagination {...pagination} />
  </>;
}
