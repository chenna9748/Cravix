import { useApp } from "../context/AppContext.jsx";

export default function FoodCard({ item, restaurantId, compact = false, horizontal = false, restaurantOpen = true }) {
  const { cart, addToCart, changeQuantity } = useApp();
  const quantity = cart.restaurantId === restaurantId
    ? cart.items.find((line) => line.item.id === item.id)?.quantity || 0
    : 0;
  const action = item.available ? quantity > 0 ? (
    <div className="quantity-control" aria-label={`Quantity ${quantity}`}>
      <button type="button" onClick={() => changeQuantity(item.id, -1)} aria-label={`Remove one ${item.name}`}>−</button>
      <b>{quantity}</b>
      <button type="button" onClick={() => changeQuantity(item.id, 1)} aria-label={`Add one ${item.name}`}>+</button>
    </div>
  ) : restaurantOpen ? (
    <button type="button" className="add-button" onClick={() => addToCart(restaurantId, item)}>ADD <span>+</span></button>
  ) : <span className="unavailable-label">Closed now</span>
  : <span className="unavailable-label">Sold out</span>;

  return (
    <article className={`food-card${compact ? " food-card-compact" : ""}${horizontal ? " food-card-horizontal" : ""}${!item.available ? " food-unavailable" : ""}`}>
      <div className="food-photo-wrap">
        <img className="food-photo" src={item.image} alt={item.name} loading="lazy" />
        {item.bestseller && <span className="bestseller">CAMPUS FAVOURITE</span>}
        <span className={`diet-dot ${item.veg ? "veg" : "nonveg"}`} role="img" aria-label={item.veg ? "Vegetarian" : "Non-vegetarian"} />
        {horizontal && <div className="food-photo-action">{action}</div>}
      </div>
      <div className="food-card-copy">
        <div className="food-title-row"><h3>{item.name}</h3><strong>₹{item.price}</strong></div>
        <p>{item.description}</p>
        <div className="food-card-bottom">
          <span className="food-category">{item.category}</span>
          {!horizontal && action}
        </div>
      </div>
    </article>
  );
}
