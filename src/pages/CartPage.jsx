import { Link } from "react-router-dom";
import FoodCard from "../components/FoodCard.jsx";
import { useApp } from "../context/AppContext.jsx";
import { calculateOrderCharges } from "../utils/pricing.js";

const money = (amount) => `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function CartPage() {
  const { cart, profile, restaurantData, promotions, changeQuantity, setInstructions, clearCart } = useApp();
  const restaurant = restaurantData.find((entry) => entry.id === cart.restaurantId);
  const subtotal = cart.items.reduce((sum, line) => sum + line.item.price * line.quantity, 0);
  const charges = calculateOrderCharges(subtotal);
  const cartItemIds = new Set(cart.items.map((line) => line.item.id));
  const pairings = restaurant?.menu.filter((item) => item.available && !cartItemIds.has(item.id)).slice(0, 2) || [];

  if (!cart.items.length) return <div className="empty-cart-page"><span className="empty-bowl">◌</span><p className="eyebrow">YOUR NEXT GOOD MEAL IS CLOSE</p><h1>Your cart is <em>taking a break.</em></h1><p>Pick something delicious from one of your campus favourites.</p><Link className="primary-button" to="/restaurants">Explore restaurants <span>→</span></Link></div>;
  if (!restaurant) return <div className="empty-cart-page"><h1>Your cart is <em>unavailable.</em></h1><p>The restaurant is not available for your current campus. Clear the cart to order from a local restaurant.</p><button className="primary-button" type="button" onClick={clearCart}>Clear cart</button></div>;

  return (
    <div className="cart-page cart-app-page">
      <div className="cart-app-heading">
        <Link to={`/restaurants/${restaurant?.id}`} className="back-link">← Add more items</Link>
        <p className="eyebrow">DELIVERING TO {profile.hostelType || "YOUR HOSTEL"} · ROOM {profile.room || "—"}</p>
        <h1>Your <em>order.</em></h1>
      </div>

      {promotions[0] && <div className="cart-promo"><span className="cart-promo-icon">％</span><div><b>Special offer for your order</b><span>{promotions[0].title} · Enter <strong>{promotions[0].code}</strong> at checkout</span></div><Link to="/checkout">View →</Link></div>}

      <div className={`cart-layout${pairings.length ? " has-pairings" : ""}`}>
        <section className="cart-items-panel">
          <div className="cart-restaurant-heading"><span className="restaurant-monogram">{restaurant?.name?.slice(0, 1)}</span><div><b>{restaurant?.name}</b><small>Prepared &amp; delivered by the restaurant</small></div><span className="restaurant-open-indicator">{restaurant?.open ? "● OPEN" : "● CLOSED"}</span></div>
          {cart.items.map(({ item, quantity }) => <article className="cart-line" key={item.id}><img src={item.image} alt="" /><div className="cart-line-copy"><b>{item.name}</b><small><span className={`diet-dot ${item.veg ? "veg" : "nonveg"}`} /> {item.veg ? "Veg" : "Non-veg"} · {item.category}{!item.available && " · Unavailable"}</small></div><div className="quantity-control"><button type="button" aria-label={`Remove one ${item.name}`} onClick={() => changeQuantity(item.id, -1)}>−</button><b>{quantity}</b><button type="button" disabled={!item.available || !restaurant?.open} aria-label={`Add one ${item.name}`} onClick={() => changeQuantity(item.id, 1)}>+</button></div><strong>{money(item.price * quantity)}</strong></article>)}
          <label className="instructions-field"><span>✎ Add a note for the restaurant</span><textarea value={cart.instructions} onChange={(event) => setInstructions(event.target.value)} maxLength={180} placeholder="Less spicy, no onions, extra chutney..." /><small>{cart.instructions.length}/180</small></label>
          <button className="clear-cart" type="button" onClick={clearCart}>Remove all items</button>
        </section>
        {pairings.length > 0 && <section className="cart-pairings"><div className="section-heading"><div><p className="eyebrow">A LITTLE SOMETHING EXTRA</p><h2>You may like these too</h2></div></div><div className="food-grid">{pairings.map((item) => <FoodCard key={item.id} item={item} restaurantId={restaurant.id} compact restaurantOpen={restaurant.open} />)}</div></section>}
        <aside className="bill-card cart-bill-card"><p className="eyebrow">ORDER SUMMARY</p><h2>Bill details</h2><div className="bill-row"><span>Food subtotal</span><b>{money(subtotal)}</b></div><div className="bill-row"><span>GST on food</span><b>{money(charges.foodGstPaise / 100)}</b></div><div className="bill-row"><span>Delivery charge</span><b>{money(0)}</b></div><div className="bill-row"><span>Platform fee</span><b>{money(charges.platformFeePaise / 100)}</b></div><div className="bill-row"><span>GST on platform fee</span><b>{money(charges.platformGstPaise / 100)}</b></div><p className="gst-note">GST is managed by the platform and restaurant; no additional GST is charged here.</p><div className="bill-total"><span>Total to pay</span><b>{money(charges.totalPaise / 100)}</b></div><p className="cash-note">Coupons can be applied at checkout.</p><Link className="primary-button full-button cart-desktop-checkout" to="/checkout">Continue to checkout <span>→</span></Link></aside>
      </div>

      <Link className="cart-mobile-checkout" to="/checkout"><span><small>TOTAL · DELIVERY FREE</small><b>{money(charges.totalPaise / 100)}</b></span><strong>Continue <span>→</span></strong></Link>
    </div>
  );
}
