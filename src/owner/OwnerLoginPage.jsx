import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useApp } from "../context/AppContext.jsx";
import LoginPage from "../pages/LoginPage.jsx";

export default function OwnerLoginPage() {
  const { isAuthenticated, access, logout } = useApp();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");

  async function switchAccount() {
    setSigningOut(true);
    setError("");
    if (!await logout()) {
      setError("Could not sign out. Please try again.");
      setSigningOut(false);
    }
  }

  if (!isAuthenticated) return <LoginPage owner />;
  if (access.owner) return <Navigate to="/restaurant/dashboard" replace />;

  return <main className="login-page"><section className="login-card">
    <div className="login-mark"><img src="/cravix-logo.jpeg" alt="Cravixe" /></div>
    <p className="eyebrow">CRAVIXE RESTAURANT PARTNERS</p>
    <h1>Restaurant <em>access needed.</em></h1>
    <p>Your current account is not assigned to a restaurant. Ask an administrator to assign it, or sign out and use an assigned account.</p>
    {error && <p className="login-error" role="alert">{error}</p>}
    <button className="primary-button full-button" type="button" disabled={signingOut} onClick={switchAccount}>{signingOut ? "Signing out..." : "Sign out and use another account"} <span>→</span></button>
    <Link className="auth-interface-link" to="/restaurant/signup">Register a restaurant →</Link>
    <Link className="auth-interface-link" to="/">← Return to customer app</Link>
  </section></main>;
}
