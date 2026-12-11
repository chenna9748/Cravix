import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useApp } from "../context/AppContext.jsx";

const steps = [
  { key: "placed", title: "Order placed", detail: "Your order is with the restaurant." },
  { key: "accepted", title: "Restaurant accepted", detail: "The kitchen has confirmed your order." },
  { key: "preparing", title: "Food is being prepared", detail: "Fresh food, made just for you." },
  { key: "ready", title: "Food is ready", detail: "Your order is packed and ready to go." },
  { key: "out-for-delivery", title: "On the way to your hostel", detail: "The restaurant team is bringing it over." },
  { key: "delivered", title: "Order delivered to you", detail: "Your order has been delivered." },
];
const money = (amount) => `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function OrdersPage() {
  const { orderId } = useParams();
  const { orders, profile, updateOrderStatus, addToCart, restaurantData, notify, loadOrders } = useApp();
  const [refreshError, setRefreshError] = useState("");
  const navigate = useNavigate();
  useEffect(() => {
    let active = true;
    async function refresh() {
      try { await loadOrders(); if (active) setRefreshError(""); }
      catch (error) { if (active) setRefreshError(error.message); }
    }
    refresh();
    const timer = window.setInterval(refresh, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [loadOrders]);
  const mine = orders.filter((order) => order.studentId === profile.id);
  const order = orderId ? mine.find((entry) => entry.id === orderId) : mine[0];
  const visibleSteps = order?.status === "out-for-delivery" ? steps : steps.filter((step) => step.key !== "out-for-delivery");
  const activeStep = visibleSteps.findIndex((step) => step.key === order?.status);
  const restaurant = restaurantData.find((entry) => entry.id === order?.restaurantId);

  function reorder(previousOrder) {
    previousOrder.items.forEach(({ item, quantity }) => {
      for (let count = 0; count < quantity; count += 1) addToCart(previousOrder.restaurantId, item);
    });
    navigate("/cart");
  }

  async function cancelOrder() {
    try {
      await updateOrderStatus(order.id, "cancelled");
    } catch (error) {
      notify(error.message);
    }
  }

  if (orderId && !order) return <div className="empty-results"><span>◷</span><h2>We couldn't find that order.</h2><Link to="/orders" className="primary-button">See your orders</Link></div>;
  if (!order) return <div className="empty-results"><span>◷</span><p className="eyebrow">YOUR FOOD STORY STARTS HERE</p><h2>No orders just yet.</h2><p>Your next favourite meal is only a few taps away.</p><Link className="primary-button" to="/restaurants">Find your next bite <span>→</span></Link></div>;

  return <div className="orders-page">
    {refreshError && <p className="login-error" role="alert">Could not refresh order status: {refreshError}</p>}
    <div className="page-title"><div><p className="eyebrow">{order.status === "delivered" ? "THANKS FOR ORDERING LOCAL" : ["cancelled", "rejected"].includes(order.status) ? "ORDER UPDATE" : order.status === "pending-payment" ? "PAYMENT PENDING" : "YOUR FOOD IS IN GOOD HANDS"}</p><h1>{order.status === "delivered" ? "That was a good call." : ["cancelled", "rejected"].includes(order.status) ? "Order not completed." : order.status === "pending-payment" ? "Waiting for payment." : "It's happening."}</h1><p>Order <b>{order.id}</b> · {new Date(order.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p></div>{!["cancelled", "rejected", "pending-payment"].includes(order.status) && <span className="order-eta"><b>{order.status === "delivered" ? "✓" : `${order.estimatedMinutes} min`}</b><small>{order.status === "delivered" ? "COMPLETED" : "EST. TO YOUR HOSTEL"}</small></span>}</div>
    <div className="tracking-layout"><section className="tracking-card">
      <div className="tracking-restaurant"><div className="restaurant-monogram">{restaurant?.name?.slice(0, 1) || "H"}</div><div><b>{order.restaurantName}</b><small>{restaurant?.cuisines?.join(" · ") || "Campus kitchen"}</small></div><Link to={`/restaurants/${order.restaurantId}`} aria-label="View restaurant">↗</Link></div>
      {["rejected", "cancelled"].includes(order.status) ? <div className="rejected-order"><span>!</span><div><b>{order.status === "rejected" ? "The restaurant couldn't take this order." : order.paymentStatus === "failed" ? "Payment failed or timed out." : "This order was cancelled."}</b><p>{order.paymentStatus === "refund_required" ? "Your payment requires a manual refund. Please contact the restaurant or support." : order.paymentStatus === "failed" ? "The order was not placed. If money was deducted, contact support before paying again." : order.status === "rejected" ? "Please contact the restaurant or choose another campus favourite." : "This order was cancelled before the restaurant accepted it."}</p></div></div> : order.status === "pending-payment" ? <div className="rejected-order"><span>!</span><div><b>Waiting for payment confirmation.</b><p>Unconfirmed online payments time out after two minutes. If money is deducted after the timeout, contact support for a manual refund.</p></div></div> : <div className="timeline">{visibleSteps.map((step, index) => {
        const complete = index <= activeStep;
        const current = index === activeStep;
        return <div key={step.key} className={`timeline-step${complete ? " complete" : ""}${current ? " current" : ""}`}><div className="timeline-marker">{complete ? index < activeStep ? "✓" : "•" : ""}</div><div className="timeline-copy"><b>{step.title}</b><small>{step.detail}</small></div></div>;
      })}</div>}
      <div className="tracking-contact"><div><span>Questions about your order?</span><b>The restaurant delivers it themselves.</b></div>{restaurant?.phone ? <a href={`tel:${restaurant.phone.replace(/\D/g, "")}`} className="outline-button">Call restaurant <span>↗</span></a> : <span className="contact-coming">Contact available in production</span>}</div>
      {order.status === "placed" && order.paymentMethod === "Cash on delivery" && <button className="cancel-order" type="button" onClick={cancelOrder}>Cancel order</button>}
    </section>
    <aside className="order-details-card"><p className="eyebrow">IN THE BAG</p><h2>Your order</h2><div className="order-lines">{order.items.map(({ item, quantity }) => <div key={item.id}><span>{quantity} × {item.name}</span><b>{money(item.price * quantity)}</b></div>)}</div>{order.instructions && <div className="order-instructions"><small>NOTE FOR THE KITCHEN</small><span>{order.instructions}</span></div>}<div className="bill-row"><span>Food subtotal</span><b>{money(order.subtotal)}</b></div>{order.discount > 0 && <div className="bill-row discount-row"><span>{order.couponCode} discount</span><b>−{money(order.discount)}</b></div>}{order.foodGstPaise != null && <div className="bill-row"><span>GST on food</span><b>{money(order.foodGstPaise / 100)}</b></div>}<div className="bill-row"><span>Delivery charge</span><b>{money(order.deliveryFee)}</b></div>{order.platformFeePaise != null && <div className="bill-row"><span>Platform fee</span><b>{money(order.platformFeePaise / 100)}</b></div>}{order.platformGstPaise != null && <div className="bill-row"><span>GST on platform fee</span><b>{money(order.platformGstPaise / 100)}</b></div>}{order.foodGstPaise === 0 && order.platformGstPaise === 0 && <p className="gst-note">GST is managed by the platform and restaurant; no additional GST was charged.</p>}<div className="bill-total"><span>Total · {order.paymentMethod}</span><b>{money(order.total)}</b></div>{order.status === "delivered" && <button className="primary-button full-button reorder-button" type="button" onClick={() => reorder(order)}>Order this again <span>↻</span></button>}</aside></div>
    {mine.length > 1 && <section className="order-history"><div className="section-heading"><div><p className="eyebrow">ALL YOUR GOOD CALLS</p><h2>Order history</h2></div></div><div className="history-list">{mine.map((entry) => <div className="history-row" key={entry.id}><div><b>{entry.restaurantName}</b><small>{new Date(entry.createdAt).toLocaleDateString("en-IN", { dateStyle: "medium" })} · {entry.items.map((line) => `${line.quantity} × ${line.item.name}`).join(", ")}</small></div><span className={`history-status status-${entry.status}`}>{entry.status.replaceAll("-", " ")}</span><b>{money(entry.total)}</b><button type="button" onClick={() => navigate(`/orders/${entry.id}`)}>View order →</button></div>)}</div></section>}
  </div>;
}
