import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import AppShell from "./components/AppShell.jsx";
import { useApp } from "./context/AppContext.jsx";
import AdminPage from "./pages/AdminPage.jsx";
import CartPage from "./pages/CartPage.jsx";
import CheckoutPage from "./pages/CheckoutPage.jsx";
import HomePage from "./pages/HomePage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import OrdersPage from "./pages/OrdersPage.jsx";
import PhotoCreditsPage from "./pages/PhotoCreditsPage.jsx";
import ProfileEditPage from "./pages/ProfileEditPage.jsx";
import ProfilePage from "./pages/ProfilePage.jsx";
import RestaurantPage from "./pages/RestaurantPage.jsx";
import RestaurantsPage from "./pages/RestaurantsPage.jsx";
import StaffPage from "./pages/StaffPage.jsx";
import OwnerLayout from "./owner/OwnerLayout.jsx";
import OwnerDashboard from "./owner/OwnerDashboard.jsx";
import OwnerOrders from "./owner/OwnerOrders.jsx";
import OwnerMenu from "./owner/OwnerMenu.jsx";
import OwnerEarnings from "./owner/OwnerEarnings.jsx";
import OwnerPayouts from "./owner/OwnerPayouts.jsx";
import OwnerProfile from "./owner/OwnerProfile.jsx";
import OwnerLoginPage from "./owner/OwnerLoginPage.jsx";

export default function App() {
  const { isAuthenticated, authReady, access } = useApp();
  const location = useLocation();
  const requestedPath = `${location.pathname}${location.search}${location.hash}`;

  if (!authReady) return <main className="login-page"><p role="status">Connecting to your campus account…</p></main>;

  return (
    <Routes>
      <Route path="login" element={isAuthenticated ? <Navigate to={access.owner ? "/restaurant/dashboard" : access.admin ? "/admin" : "/"} replace /> : <LoginPage />} />
      <Route path="restaurant/login" element={<OwnerLoginPage />} />
      <Route path="restaurant/signup" element={access.owner ? <Navigate to="/restaurant/dashboard" replace /> : <LoginPage owner register />} />
      <Route path="restaurant" element={!isAuthenticated || !access.owner ? <Navigate to="/restaurant/login" replace /> : <OwnerLayout />}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<OwnerDashboard />} />
        <Route path="orders" element={<OwnerOrders key="orders" />} />
        <Route path="history" element={<OwnerOrders key="history" history />} />
        <Route path="menu" element={<OwnerMenu />} />
        <Route path="earnings" element={<OwnerEarnings />} />
        <Route path="payouts" element={<OwnerPayouts />} />
        <Route path="profile" element={<OwnerProfile />} />
      </Route>
      <Route element={isAuthenticated ? <AppShell /> : <Navigate to="/login" replace state={{ from: requestedPath }} />}>
        <Route index element={<HomePage />} />
        <Route path="restaurants" element={<RestaurantsPage />} />
        <Route path="restaurants/:restaurantId" element={<RestaurantPage />} />
        <Route path="cart" element={<CartPage />} />
        <Route path="checkout" element={<CheckoutPage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="orders/:orderId" element={<OrdersPage />} />
        <Route path="photo-credits" element={<PhotoCreditsPage />} />
        <Route path="profile" element={access.owner ? <Navigate to="/restaurant/profile" replace /> : <ProfilePage />} />
        <Route path="profile/edit" element={access.owner ? <Navigate to="/restaurant/profile" replace /> : <ProfileEditPage />} />
        <Route path="delivery/edit" element={<ProfileEditPage />} />
        <Route path="restaurant-dashboard" element={<StaffPage />} />
        <Route path="admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
