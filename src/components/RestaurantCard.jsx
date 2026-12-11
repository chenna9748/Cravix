import { useState } from "react";
import { Link } from "react-router-dom";

export default function RestaurantCard({ restaurant, compact = false }) {
  const [saved, setSaved] = useState(false);
  return (
    <article className={`restaurant-card${compact ? " restaurant-card-compact" : ""}${restaurant.open ? "" : " restaurant-closed"}`}>
      <div className="restaurant-photo-wrap">
        <Link to={`/restaurants/${restaurant.id}`} aria-label={`View ${restaurant.name}`}><img className="restaurant-photo" src={restaurant.image} alt="" loading="lazy" /></Link>
        <span className="free-delivery">FREE DELIVERY</span>
        {restaurant.offer && <span className="restaurant-offer">{restaurant.offer}</span>}
        {!restaurant.open && <span className="closed-overlay">Opens later today</span>}
        <button className={`save-button${saved ? " saved" : ""}`} type="button" aria-label={`${saved ? "Remove" : "Save"} ${restaurant.name}`} aria-pressed={saved} onClick={() => setSaved((value) => !value)}>♡</button>
      </div>
      <Link className="restaurant-card-info" to={`/restaurants/${restaurant.id}`}>
        <div className="restaurant-name-row"><h3>{restaurant.name}</h3><span className="rating"><b>★</b> {restaurant.rating}</span></div>
        <p>{restaurant.cuisines.join(" · ")}</p>
        <div className="restaurant-meta"><span>◷ {restaurant.time}</span><span className={restaurant.open ? "open-dot" : "closed-dot"}>{restaurant.open ? "Open now" : "Closed"}</span></div>
      </Link>
    </article>
  );
}
