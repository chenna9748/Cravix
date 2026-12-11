import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import FoodCard from "../components/FoodCard.jsx";
import { useApp } from "../context/AppContext.jsx";

const sectionId = (section) => section.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const formatMoney = (value) => `₹${value.toLocaleString("en-IN")}`;

export default function RestaurantPage() {
  const { restaurantId } = useParams();
  const { restaurantData } = useApp();
  const [query, setQuery] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const restaurant = restaurantData.find((entry) => entry.id === restaurantId);
  const visibleMenu = useMemo(() => restaurant?.menu.filter((item) => {
    const matchesQuery = `${item.name} ${item.description} ${item.category}`.toLowerCase().includes(query.toLowerCase());
    return matchesQuery && (!vegOnly || item.veg);
  }) || [], [query, restaurant, vegOnly]);
  const sections = useMemo(() => [...new Set(visibleMenu.map((item) => item.category))], [visibleMenu]);

  if (!restaurant) return <div className="not-found"><h1>That kitchen isn't on the menu.</h1><Link to="/restaurants">Browse campus favourites →</Link></div>;

  return (
    <div className="restaurant-page restaurant-app-page">
      <Link to="/restaurants" className="back-link">← All restaurants</Link>
      <div className="restaurant-hero">
        <img src={restaurant.image} alt="" />
        <div className="restaurant-hero-overlay" />
        <div className="restaurant-hero-copy"><span className="free-delivery">FREE DELIVERY</span><h1>{restaurant.name}</h1><p>{restaurant.tagline}</p><div className="restaurant-hero-meta"><span>★ {restaurant.rating} <small>({restaurant.reviews} ratings)</small></span><span>◷ {restaurant.time}</span><span>{restaurant.cuisines.join(" · ")}</span></div><span className={restaurant.open ? "status-pill status-open" : "status-pill status-closed"}>{restaurant.open ? "● Open now" : "● Closed right now"}</span></div>
      </div>
      <div className="menu-offer"><span>✦</span><div><b>{restaurant.offer || "A campus favourite, made fresh."}</b><small>From {restaurant.name} · Free delivery to your hostel</small></div><span className="offer-arrow">→</span></div>

      <div className="menu-search-row">
        <label className="search-bar menu-search"><span className="search-icon">⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search in ${restaurant.name}...`} aria-label={`Search menu in ${restaurant.name}`} /></label>
        <button className={vegOnly ? "veg-toggle active" : "veg-toggle"} type="button" aria-pressed={vegOnly} onClick={() => setVegOnly((value) => !value)}><span className="diet-dot veg" /> VEG</button>
      </div>

      <div className="menu-layout">
        <aside className="menu-sidebar"><p className="eyebrow">MENU CATEGORIES</p>{sections.map((section) => <a key={section} href={`#${sectionId(section)}`}>{section}<span>→</span></a>)}<div className="sidebar-delivery">✳<b>Zero delivery fee</b><small>Always. Not just today.</small></div></aside>
        <div className="menu-content"><div className="menu-heading"><div><p className="eyebrow">FRESH FROM THE KITCHEN</p><h2>{query ? "Search results" : "Recommended for you"}</h2></div><span><i className="diet-dot veg" /> Veg <i className="diet-dot nonveg" /> Non-veg</span></div>
          {sections.length
            ? sections.map((section) => <section id={sectionId(section)} className="menu-section" key={section}><div className="menu-section-title"><h3>{section}</h3><span>{visibleMenu.filter((item) => item.category === section).length} items</span></div><div className="menu-food-grid">{visibleMenu.filter((item) => item.category === section).map((item) => <FoodCard key={item.id} item={item} restaurantId={restaurant.id} restaurantOpen={restaurant.open} horizontal />)}</div></section>)
            : <div className="empty-results"><span>⌕</span><h2>No menu items found.</h2><p>Try a different search or turn off the veg filter.</p><button className="primary-button" type="button" onClick={() => { setQuery(""); setVegOnly(false); }}>Clear search and filters</button></div>}
        </div>
      </div>
    </div>
  );
}
