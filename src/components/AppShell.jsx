import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useApp } from "../context/AppContext.jsx";
import OrderDecisionNotifications from "./OrderDecisionNotifications.jsx";
import { calculateOrderCharges } from "../utils/pricing.js";

const links = [
  { to: "/", label: "Discover" },
  { to: "/restaurants", label: "Restaurants" },
  { to: "/orders", label: "My orders" },
];

export default function AppShell() {
  const { cart, profile, notice, restaurantData, access, loadOrders } = useApp();
  const location = useLocation();
  const quantity = cart.items.reduce((sum, line) => sum + line.quantity, 0);
  const subtotal = cart.items.reduce((sum, line) => sum + line.item.price * line.quantity, 0);
  const total = calculateOrderCharges(subtotal).totalPaise / 100;
  const restaurant = restaurantData.find((entry) => entry.id === cart.restaurantId);
  const showCartBar = quantity > 0 && location.pathname !== "/cart" && location.pathname !== "/checkout";

  return (
    <div className="app">
      <div className="announcement"><span className="announcement-spark">✦</span> Made for campus. Delivered by your local favourites. <b>Delivery is always free.</b></div>
      <header className="site-header">
        <Link className="brand" to="/" aria-label="Cravixe home">
          <span className="brand-icon"><img src="/cravix-logo.jpeg" alt="" /></span>
          <span>Cr<span className="brand-highlight">avixe</span><small>YOUR CAMPUS, YOUR CRAVINGS</small></span>
        </Link>
        <nav className="desktop-nav" aria-label="Main navigation">
          {links.map((link) => <NavLink key={link.to} end={link.to === "/"} to={link.to}>{link.label}</NavLink>)}
          {access.admin && <NavLink to="/admin">Admin dashboard</NavLink>}
        </nav>
        <div className="header-actions">
          <Link className="delivery-pill" to={access.owner ? "/delivery/edit" : "/profile"}><span className="pin">⌖</span><span><small>DELIVERING TO</small>{profile.hostelType || "Add hostel type"}</span><b>⌄</b></Link>
          <Link className="avatar-link" to="/profile" aria-label="Your profile">{profile.name?.charAt(0) || "S"}</Link>
        </div>
      </header>
      <main className="page-main"><Outlet /></main>
      {showCartBar && <Link className="cart-floating-bar" to="/cart" aria-label={`View cart with ${quantity} ${quantity === 1 ? "item" : "items"}, total ₹${total.toLocaleString("en-IN")}`}>
        <span className="cart-floating-count">{quantity}</span>
        <span className="cart-floating-copy"><b>{quantity} {quantity === 1 ? "item" : "items"} added</b><small>{restaurant?.name || "Your order"}</small></span>
        <b className="cart-floating-total">₹{total.toLocaleString("en-IN")}</b>
        <span className="cart-floating-action">View cart <span aria-hidden="true">→</span></span>
      </Link>}
      <footer className="site-footer"><Link className="footer-brand" to="/">Cravixe<span>®</span></Link><span>Good food, closer to home.</span><span><Link className="footer-admin-link" to="/photo-credits">Photo credits</Link> · <Link className="footer-admin-link" to="/restaurant/login">Restaurant owner login</Link>{access.admin && <> · <Link className="footer-admin-link" to="/admin">Platform admin</Link></>}</span></footer>
      <nav className={`mobile-nav${access.admin ? " mobile-nav-admin" : ""}`} aria-label="Mobile navigation">
        <NavLink end to="/"><span>⌂</span>Home</NavLink>
        <NavLink to="/restaurants"><span>⌕</span>Explore</NavLink>
        <NavLink to="/orders"><span>◷</span>Orders</NavLink>
        <NavLink to="/profile"><span>◉</span>Profile</NavLink>
        {access.admin && <NavLink to="/admin"><span aria-hidden="true">⚙</span>Admin</NavLink>}
      </nav>
      {notice && <div className="toast" role="status">{notice}</div>}
      <OrderDecisionNotifications key={profile.id} loadOrders={loadOrders} />
    </div>
  );
}
