import { Link, useNavigate } from "react-router-dom";
import { useApp } from "../context/AppContext.jsx";

export default function ProfilePage() {
  const { profile, orders, logout } = useApp();
  const navigate = useNavigate();
  const orderCount = orders.filter((order) => order.studentId === profile.id).length;

  async function signOut() {
    if (await logout()) navigate("/login", { replace: true });
  }

  return <div className="profile-page">
    <div className="page-title"><div><p className="eyebrow">YOUR CORNER OF CAMPUS</p><h1>Your <em>profile.</em></h1><p>Save your details once. Checkout stays a two-tap affair.</p></div><div className="profile-order-count"><b>{orderCount}</b><span>ORDERS<br />PLACED</span></div></div>
    <div className="profile-layout profile-overview-layout"><aside className="profile-aside"><div className="profile-avatar">{profile.name?.charAt(0) || "S"}</div><h2>{profile.name || "Student"}</h2><p>{profile.email || "Email not added"}</p><div className="saved-address"><span>⌖</span><div><small>DELIVERY ADDRESS</small><b>{profile.hostelType || "Select hostel type"}</b><span>{profile.college} · Block {profile.block || "—"} · Room {profile.room || "—"}</span></div></div><Link to="/profile/edit" className="profile-edit-link"><span>✎ &nbsp; Edit profile</span><span aria-hidden="true">→</span></Link><Link to="/orders" className="profile-order-link">◷ &nbsp; See my orders <span>→</span></Link><div className="privacy-note"><span>♧</span><p>Your profile is saved securely with your verified account.</p></div><div className="profile-bottom"><button type="button" onClick={signOut}>Log out</button></div></aside></div>
  </div>;
}
