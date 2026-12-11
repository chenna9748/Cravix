import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import RestaurantCard from "../components/RestaurantCard.jsx";
import { categories } from "../data/mockData.js";
import { useApp } from "../context/AppContext.jsx";
import { sortRestaurants } from "../utils/restaurantSort.js";

export default function RestaurantsPage() {
  const { profile, restaurantData } = useApp();
  const [params, setParams] = useSearchParams();
  const query = params.get("q") || "";
  const cuisine = params.get("cuisine") || "";
  const sortParam = params.get("sort");
  const sort = sortParam === "rating" || sortParam === "open" ? sortParam : "recommended";
  const openOnly = params.get("open") === "1";
  const vegOnly = params.get("veg") === "1";

  const filtered = useMemo(() => {
    const result = restaurantData.filter((restaurant) => {
      const text = `${restaurant.name} ${restaurant.tagline} ${restaurant.cuisines.join(" ")} ${restaurant.menu.map((item) => item.name).join(" ")}`.toLowerCase();
      const matchesQuery = text.includes(query.toLowerCase());
      const matchesCuisine = !cuisine || restaurant.cuisines.some((entry) => entry.toLowerCase() === cuisine.toLowerCase()) || restaurant.menu.some((item) => item.category.toLowerCase() === cuisine.toLowerCase());
      const matchesOpen = !openOnly || restaurant.open;
      const matchesVeg = !vegOnly || restaurant.menu.some((item) => item.veg && item.available);
      return matchesQuery && matchesCuisine && matchesOpen && matchesVeg;
    });
    return sortRestaurants(result, sort);
  }, [cuisine, openOnly, query, restaurantData, sort, vegOnly]);

  function updateParam(key, value) {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  }

  function clearFilters() {
    setParams(query ? { q: query } : {});
  }

  return (
    <div className="listing-page discovery-listing">
      <div className="listing-heading">
        <div><p className="eyebrow">DELIVERING TO {profile.hostelType || "YOUR HOSTEL"}</p><h1>Restaurants <em>around us.</em></h1><p>Local campus kitchens, freshly prepared and delivered free.</p></div>
        <div className="listing-count"><b>{restaurantData.length}</b><span>LOCAL<br />FAVOURITES</span></div>
      </div>

      <label className="search-bar listing-search discovery-search">
        <span className="search-icon">⌕</span>
        <input value={query} onChange={(event) => updateParam("q", event.target.value)} placeholder="Restaurant name or a dish..." aria-label="Search restaurants or dishes" />
        {query && <button className="clear-search" type="button" aria-label="Clear search" onClick={() => updateParam("q", "")}>×</button>}
      </label>

      <nav className="cuisine-rail listing-cuisine-rail" aria-label="Browse food categories">
        <Link className={!cuisine ? "cuisine-shortcut cuisine-all selected" : "cuisine-shortcut cuisine-all"} to="/restaurants"><span>✦</span><b>All</b></Link>
        {categories.map((category) => <Link className={cuisine === category.name ? "cuisine-shortcut selected" : "cuisine-shortcut"} key={category.name} to={`/restaurants?cuisine=${encodeURIComponent(category.name)}`}><span>{category.icon}</span><b>{category.name}</b></Link>)}
      </nav>

      <div className="discovery-filters listing-discovery-filters">
        <button className={openOnly ? "discovery-filter active" : "discovery-filter"} type="button" aria-pressed={openOnly} onClick={() => updateParam("open", openOnly ? "" : "1")}>☷ &nbsp; Open now</button>
        <span className="delivery-proof">₹0 delivery</span>
        <button className={sort === "rating" ? "discovery-filter active" : "discovery-filter"} type="button" aria-pressed={sort === "rating"} onClick={() => updateParam("sort", sort === "rating" ? "" : "rating")}>★ &nbsp; Top rated</button>
        <button className={vegOnly ? "veg-toggle active" : "veg-toggle"} type="button" aria-pressed={vegOnly} onClick={() => updateParam("veg", vegOnly ? "" : "1")}><span className="diet-dot veg" /> VEG</button>
      </div>

      <div className="listing-result-row"><span><b>{filtered.length}</b> restaurants delivering near you</span><span className="free-note">✳ Delivery is always free</span></div>
      {filtered.length
        ? <div className="restaurant-grid restaurant-grid-wide nearby-list">{filtered.map((restaurant) => <RestaurantCard restaurant={restaurant} key={restaurant.id} />)}</div>
        : <div className="empty-results"><span>⌕</span><h2>No bites found just yet.</h2><p>{restaurantData.length ? "Try a different dish or clear the current filters." : "No restaurants are available for your campus yet."}</p>{restaurantData.length > 0 && <button className="primary-button" type="button" onClick={clearFilters}>Clear filters</button>}</div>}
      <p className="campus-footnote">All restaurants are local campus partners. Orders are prepared and delivered by each restaurant's own team.</p>
    </div>
  );
}
