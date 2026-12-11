import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import RestaurantCard from "../components/RestaurantCard.jsx";
import { categories } from "../data/mockData.js";
import { useApp } from "../context/AppContext.jsx";
import { sortRestaurants } from "../utils/restaurantSort.js";

export default function HomePage() {
  const { profile, restaurantData, orders, promotions } = useApp();
  const [query, setQuery] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [sortMode, setSortMode] = useState("recommended");
  const navigate = useNavigate();

  const nearbyRestaurants = useMemo(() => {
    const result = restaurantData.filter((restaurant) => (
      (!openOnly || restaurant.open)
      && (!vegOnly || restaurant.menu.some((item) => item.veg && item.available))
    ));
    return sortRestaurants(result, sortMode);
  }, [openOnly, restaurantData, sortMode, vegOnly]);
  const recentOrder = orders.find((order) => order.studentId === profile.id);
  const recentRestaurantOpen = recentOrder?.status === "delivered" && restaurantData.some((restaurant) => restaurant.id === recentOrder.restaurantId && restaurant.open);

  function search(event) {
    event.preventDefault();
    navigate(`/restaurants${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ""}`);
  }

  return (
    <div className="home-page discovery-home">
      <section className="home-discovery">
        <div className="home-discovery-copy">
          <p className="eyebrow">YOUR CAMPUS · {profile.college || "SELECT YOUR CAMPUS"}</p>
          <h1>Good food, <em>close by.</em></h1>
          <p>Find something delicious from your campus favourites.</p>
        </div>
        <form className="search-bar discovery-search" onSubmit={search}>
          <span className="search-icon">⌕</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Restaurant name or a dish..." aria-label="Search restaurants or dishes" />
          <button type="submit" aria-label="Search restaurants">Search</button>
        </form>
      </section>

      <nav className="cuisine-rail" aria-label="Browse food categories">
        <Link className="cuisine-shortcut cuisine-all" to="/restaurants"><span>✦</span><b>All</b></Link>
        {categories.map((category) => <Link className="cuisine-shortcut" key={category.name} to={`/restaurants?cuisine=${encodeURIComponent(category.name)}`}><span>{category.icon}</span><b>{category.name}</b></Link>)}
      </nav>

      <div className="discovery-filters" aria-label="Restaurant filters">
        <button className={openOnly ? "discovery-filter active" : "discovery-filter"} type="button" aria-pressed={openOnly} onClick={() => setOpenOnly((value) => !value)}>☷ &nbsp; Open now</button>
        <Link className="discovery-filter" to="/restaurants">₹0 delivery</Link>
        <button className={sortMode === "rating" ? "discovery-filter active" : "discovery-filter"} type="button" aria-pressed={sortMode === "rating"} onClick={() => setSortMode((value) => value === "rating" ? "recommended" : "rating")}>★ &nbsp; Top rated</button>
        <button className={vegOnly ? "veg-toggle active" : "veg-toggle"} type="button" aria-pressed={vegOnly} onClick={() => setVegOnly((value) => !value)}><span className="diet-dot veg" /> VEG</button>
      </div>

      {recentRestaurantOpen && <Link className="reorder-banner" to="/orders">
        <span className="reorder-icon">↻</span><span><small>YOUR LAST GOOD IDEA</small><b>Reorder from {recentOrder.restaurantName}</b></span><span className="reorder-cta">Order again →</span>
      </Link>}

      <section className="section-block nearby-section">
        <div className="section-heading section-heading-inline"><div><p className="eyebrow">GOOD THINGS, CLOSE BY</p><h2>Restaurants around us</h2><p className="section-subtitle">Local spots delivering to {profile.hostelType || "your hostel"}.</p></div><span className="nearby-count">{nearbyRestaurants.length} places</span></div>
        {nearbyRestaurants.length > 0
          ? <div className="restaurant-grid nearby-list">{nearbyRestaurants.map((restaurant) => <RestaurantCard restaurant={restaurant} key={restaurant.id} />)}</div>
          : <div className="empty-results"><span>☷</span><h2>{restaurantData.length ? "No restaurants match these filters." : "No restaurants are available for your campus yet."}</h2><p>{restaurantData.length ? "Try turning off one of the selected filters." : "Please check back later."}</p>{restaurantData.length > 0 && <button className="primary-button" type="button" onClick={() => { setOpenOnly(false); setVegOnly(false); }}>Clear filters</button>}</div>}
      </section>

      <section className="offer-band" id="offers">
        <div className="offer-copy"><span className="offer-pill">A LITTLE SOMETHING ON US</span><h2>Big cravings.<br /><em>Small budgets.</em></h2><p>{promotions[0]?.title || "A little treat for your first order."}<br />Good food is better when it's a good deal.</p><Link to="/restaurants" className="dark-button">Find your first bite <span>→</span></Link></div>
        <div className="offer-card-stack">{promotions.slice(0, 2).map((offer) => <div className="coupon-card" key={offer.code}><span className="coupon-ornament">✳</span><small>{offer.code === "FIRSTBITE" ? "A WELCOME TREAT" : "CAMPUS SPECIAL"}</small><b>{offer.title}</b><span>{offer.detail}</span><strong>{offer.code}</strong></div>)}</div>
      </section>

      <section className="last-call"><div><span>TONIGHT'S PLANS?</span><h2>We know a place.</h2><p>{restaurantData.length} local favourites. One very happy hostel.</p></div><Link to="/restaurants" className="dark-button">See what's cooking <span>→</span></Link></section>
    </div>
  );
}
