import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useApp } from "../context/AppContext.jsx";
import { campusOptions } from "../data/campuses.js";
import { calculateOrderCharges } from "../utils/pricing.js";

const formatMoney = (value) => `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function CheckoutPage() {
  const { profile, cart, restaurantData, placeOrder, promotions, orders, notify, access } = useApp();
  const navigate = useNavigate();
  const deliveryEditPath = access.owner ? "/delivery/edit" : "/profile/edit";
  const [couponInput, setCouponInput] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [couponError, setCouponError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const restaurant = restaurantData.find((entry) => entry.id === cart.restaurantId);
  const subtotal = useMemo(() => cart.items.reduce((sum, line) => sum + line.item.price * line.quantity, 0), [cart.items]);
  const coupon = promotions.find((offer) => offer.code === couponCode);
  const couponValid = !couponCode || Boolean(coupon && subtotal >= coupon.minimum);
  const couponDiscount = !coupon || !couponValid ? 0 : coupon.discountType === "percent"
    ? Math.min(Math.round(subtotal * coupon.amount / 100), coupon.cap || subtotal)
    : Math.min(coupon.amount, subtotal);
  const charges = calculateOrderCharges(subtotal, couponDiscount);

  if (!cart.items.length || !restaurant) return <div className="empty-results"><span>🛒</span><h2>Nothing to check out yet.</h2><p>Your basket is waiting for something delicious.</p><Link className="primary-button" to="/restaurants">Find a restaurant</Link></div>;

  function applyCoupon(event) {
    event.preventDefault();
    const match = promotions.find((offer) => offer.code.toLowerCase() === couponInput.trim().toLowerCase());
    if (!match) {
      setCouponCode("");
      setCouponError("That code didn't work. Check it and try again.");
      return;
    }
    if (match.minimum && subtotal < match.minimum) {
      setCouponCode("");
      setCouponError(`Add a little more — this code needs a ${formatMoney(match.minimum)} food total.`);
      return;
    }
    if (match.code === "FIRSTBITE" && orders.some((order) => order.studentId === profile.id)) {
      setCouponCode("");
      setCouponError("FIRSTBITE is for your first order on this student profile.");
      return;
    }
    setCouponCode(match.code);
    setCouponError("");
  }

  async function submitOrder(event) {
    event.preventDefault();
    if (!profile.name?.trim() || profile.name.trim().length < 2 || !/^[6-9]\d{9}$/.test(profile.phone || "") || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email || "") || !campusOptions.includes(profile.college) || !profile.hostelType || [profile.block, profile.room].some((value) => !value?.trim())) {
      notify("Complete your saved profile before placing an order.");
      navigate(deliveryEditPath);
      return;
    }
    setSubmitting(true);
    try {
      const order = await placeOrder("Cash on delivery", coupon || null, charges.totalPaise);
      navigate(`/orders/${order.id}`);
    } catch (error) {
      notify(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  return <div className="checkout-page">
    <div className="page-title"><div><Link to="/cart" className="back-link checkout-back-link"><span className="checkout-back-arrow" aria-hidden="true">←</span> Back to cart</Link><p className="eyebrow">ALMOST THERE</p><h1>Make it <em>yours.</em></h1><p>Your food will be delivered to your saved campus hostel.</p></div></div>
    <form className="checkout-layout" onSubmit={submitOrder}>
      <div className="checkout-main">
        <section className="checkout-panel"><div className="panel-title"><span>01</span><div><h2>Delivering to</h2><p>Your saved delivery destination.</p></div></div>
          <div className="checkout-destination"><span className="delivery-person-icon">⌖</span><div className="checkout-destination-copy"><small>DELIVERING TO</small><b>{profile.name || "Add your name"}</b><span>{profile.hostelType || "Add hostel type"}</span></div><Link to={deliveryEditPath}>Edit</Link></div>
        </section>
        <section className="checkout-panel"><div className="panel-title"><span>02</span><div><h2>Payment method</h2><p>Pay the restaurant when food arrives.</p></div></div>
          <div className="payment-options"><div className="payment-option selected payment-only"><span className="payment-icon">₹</span><span><b>Cash on delivery</b><small>Pay the restaurant when food arrives</small></span></div></div>
        </section>
      </div>
      <aside className="checkout-summary"><p className="eyebrow">ORDERING FROM</p><h2>{restaurant.name}</h2><div className="checkout-order-items">{cart.items.map(({ item, quantity }) => <div key={item.id}><span>{quantity} × {item.name}</span><b>{formatMoney(item.price * quantity)}</b></div>)}</div>
        <div className="coupon-form"><label htmlFor="coupon">Have a little code?</label><div><input id="coupon" value={couponInput} onChange={(event) => setCouponInput(event.target.value)} placeholder="e.g. FIRSTBITE" /><button type="button" onClick={applyCoupon}>Apply</button></div>{couponError && <small className="coupon-error">{couponError}</small>}{couponCode && (couponValid ? <small className="coupon-success">✦ {coupon.code} applied — {formatMoney(couponDiscount)} off</small> : <small className="coupon-error">{coupon ? "The current food total no longer meets this coupon's minimum." : "This coupon is no longer available."} Remove or replace the coupon.</small>)}{couponCode && <button type="button" onClick={() => { setCouponCode(""); setCouponInput(""); setCouponError(""); }}>Remove coupon</button>}<span className="coupon-hint">Try FIRSTBITE or HOSTEL10</span></div>
        <div className="bill-row"><span>Food subtotal</span><b>{formatMoney(subtotal)}</b></div>{coupon && <div className="bill-row discount-row"><span>Campus offer</span><b>−{formatMoney(couponDiscount)}</b></div>}<div className="bill-row"><span>GST on food</span><b>{formatMoney(charges.foodGstPaise / 100)}</b></div><div className="bill-row"><span>Delivery charge</span><b>{formatMoney(0)}</b></div><div className="bill-row"><span>Platform fee</span><b>{formatMoney(charges.platformFeePaise / 100)}</b></div><div className="bill-row"><span>GST on platform fee</span><b>{formatMoney(charges.platformGstPaise / 100)}</b></div><p className="gst-note">GST is managed by the platform and restaurant; no additional GST is charged here.</p><div className="bill-total"><span>Payable on delivery</span><b>{formatMoney(charges.totalPaise / 100)}</b></div>
        {(!restaurant.open || cart.items.some(({ item }) => !item.available)) && <p className="login-error" role="alert">This restaurant is closed or an item is unavailable. Return to your cart to make changes.</p>}
        <button className="primary-button full-button place-order-button" type="submit" disabled={submitting || !restaurant.open || cart.items.some(({ item }) => !item.available) || !couponValid}>{submitting ? "Processing..." : "Place my order"} <span>→</span></button><p className="order-disclaimer">By placing your order, you agree to the restaurant preparing it fresh.</p>
        <Link className="edit-cart-link" to="/cart">← Back to basket</Link>
      </aside>
    </form>
  </div>;
}
