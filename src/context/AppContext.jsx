import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { defaultProfile } from "../data/mockData.js";
import { restaurantsForCampus } from "../data/campuses.js";
import { apiRequest } from "../services/api.js";
import { firebasePhoneAuthConfigured } from "../services/firebaseConfig.js";
import { readStorage, storageKeys, writeStorage } from "../services/storage.js";

const AppContext = createContext(null);
const emptyCart = { restaurantId: null, items: [], instructions: "" };

function storedCart() {
  return readStorage(storageKeys.cart, emptyCart);
}

export function AppProvider({ children }) {
  const [profile, setProfile] = useState(defaultProfile);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const authGeneration = useRef(0);
  const [access, setAccess] = useState({ owner: false, admin: false });
  const [storedCartValue, setCart] = useState(storedCart);
  const [orders, setOrders] = useState([]);
  const [catalog, setRestaurantData] = useState([]);
  const restaurantData = useMemo(() => restaurantsForCampus(catalog, profile.college), [catalog, profile.college]);
  const [promotions, setPromotions] = useState([]);
  const [notice, setNotice] = useState("");
  const cart = useMemo(() => {
    const restaurant = restaurantData.find((entry) => entry.id === storedCartValue.restaurantId);
    if (!restaurant) return storedCartValue;
    return {
      ...storedCartValue,
      items: storedCartValue.items.map((line) => ({
        ...line,
        item: restaurant.menu.find((item) => item.id === line.item.id) || { ...line.item, available: false },
      })),
    };
  }, [storedCartValue, restaurantData]);

  const notify = useCallback((message) => {
    setNotice(message);
    window.clearTimeout(notify.timeout);
    notify.timeout = window.setTimeout(() => setNotice(""), 3000);
  }, []);

  const loadCatalog = useCallback(async () => {
    const [restaurants, offers] = await Promise.all([
      apiRequest("/restaurants", { authenticated: false }),
      apiRequest("/offers", { authenticated: false }),
    ]);
    setRestaurantData(restaurants);
    setPromotions(offers);
  }, []);

  const loadOrders = useCallback(async () => {
    const nextOrders = await apiRequest("/orders");
    setOrders(nextOrders);
    return nextOrders;
  }, []);

  useEffect(() => {
    let active = true;
    loadCatalog().catch((error) => {
      if (active) notify(`Could not load campus data: ${error.message}`);
    });
    const catalogTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") loadCatalog().catch((error) => {
        if (active) notify(`Could not refresh campus data: ${error.message}`);
      });
    }, 30000);

    const handleAuthChange = (user) => {
      const generation = ++authGeneration.current;
      if (!user) {
        setProfile(defaultProfile);
        setOrders([]);
        setAccess({ owner: false, admin: false });
        setIsAuthenticated(false);
        setAuthReady(true);
        return;
      }

      Promise.all([apiRequest("/profile"), apiRequest("/orders"), apiRequest("/access")])
        .then(([nextProfile, nextOrders, nextAccess]) => {
          if (!active || generation !== authGeneration.current) return;
          setProfile(nextProfile);
          setOrders(nextOrders);
          setAccess(nextAccess);
          setIsAuthenticated(true);
        })
        .catch((error) => {
          if (!active || generation !== authGeneration.current) return;
          setProfile(defaultProfile);
          setOrders([]);
          setIsAuthenticated(false);
          if (error.status !== 404) notify(error.message);
        })
        .finally(() => {
          if (active && generation === authGeneration.current) setAuthReady(true);
        });
    };

    let unsubscribe = () => {};
    if (firebasePhoneAuthConfigured) {
      import("../services/firebase.js")
        .then(({ observeFirebaseAuth }) => {
          if (active) unsubscribe = observeFirebaseAuth(handleAuthChange);
        })
        .catch((error) => {
          if (!active) return;
          notify(`Could not initialize phone authentication: ${error.message}`);
          setAuthReady(true);
        });
    } else {
      setAuthReady(true);
    }

    return () => {
      active = false;
      window.clearInterval(catalogTimer);
      unsubscribe();
    };
  }, [loadCatalog, notify]);

  const authenticate = useCallback(async (nextProfile) => {
    if (!nextProfile?.id) return false;
    const nextAccess = await apiRequest("/access");
    authGeneration.current += 1;
    setProfile(nextProfile);
    setAccess(nextAccess);
    setIsAuthenticated(true);
    setAuthReady(true);
    return nextAccess;
  }, []);

  const updateProfile = useCallback(async (nextProfile) => {
    const savedProfile = await apiRequest("/profile", { method: "PUT", body: nextProfile });
    setProfile(savedProfile);
    return savedProfile;
  }, []);

  const logout = useCallback(async () => {
    try {
      const { signOutFirebaseUser } = await import("../services/firebase.js");
      await signOutFirebaseUser();
      setIsAuthenticated(false);
      setProfile(defaultProfile);
      setAccess({ owner: false, admin: false });
      setOrders([]);
      return true;
    } catch (error) {
      notify(`Could not sign out: ${error.message}`);
      return false;
    }
  }, [notify]);

  const saveCart = useCallback((nextCart) => {
    try {
      writeStorage(storageKeys.cart, nextCart);
      setCart(nextCart);
      return true;
    } catch (error) {
      notify(error.message);
      return false;
    }
  }, [notify]);

  const addToCart = useCallback((restaurantId, item) => {
    const restaurant = restaurantData.find((entry) => entry.id === restaurantId);
    if (!restaurant?.open) {
      notify(`${restaurant?.name || "This restaurant"} is closed right now.`);
      return false;
    }
    const currentItem = restaurant.menu.find((entry) => entry.id === item.id);
    if (!currentItem?.available) {
      notify("This item is no longer available.");
      return false;
    }
    if (cart.restaurantId && cart.restaurantId !== restaurantId) {
      const currentName = restaurantData.find((entry) => entry.id === cart.restaurantId)?.name || "another restaurant";
      notify(`Your cart has items from ${currentName}. Place that order or clear your cart first.`);
      return false;
    }
    const existing = cart.items.find((line) => line.item.id === item.id);
    const items = existing
      ? cart.items.map((line) => line.item.id === item.id ? { ...line, quantity: line.quantity + 1 } : line)
      : [...cart.items, { item: currentItem, quantity: 1 }];
    return saveCart({ ...cart, restaurantId, items });
  }, [cart, notify, restaurantData, saveCart]);

  const changeQuantity = useCallback((itemId, delta) => {
    if (delta > 0) {
      const restaurant = restaurantData.find((entry) => entry.id === cart.restaurantId);
      if (!restaurant?.open || !restaurant.menu.some((item) => item.id === itemId && item.available)) {
        notify("This item or restaurant is currently unavailable.");
        return;
      }
    }
    const items = cart.items
      .map((line) => line.item.id === itemId ? { ...line, quantity: line.quantity + delta } : line)
      .filter((line) => line.quantity > 0);
    saveCart({ ...cart, restaurantId: items.length ? cart.restaurantId : null, items });
  }, [cart, restaurantData, notify, saveCart]);

  const setInstructions = useCallback((instructions) => {
    saveCart({ ...cart, instructions });
  }, [cart, saveCart]);

  const clearCart = useCallback(() => saveCart(emptyCart), [saveCart]);

  const placeOrder = useCallback(async (paymentMethod, coupon = null, expectedTotalPaise) => {
    const order = await apiRequest("/orders", {
      method: "POST",
      body: {
        restaurantId: cart.restaurantId,
        items: cart.items.map(({ item, quantity }) => ({ itemId: item.id, quantity })),
        instructions: cart.instructions,
        couponCode: coupon?.code || "",
        expectedTotalPaise,
        ...(coupon ? { couponTerms: { discountType: coupon.discountType, amount: coupon.amount, minimum: coupon.minimum, cap: coupon.cap ?? null } } : {}),
        paymentMethod,
      },
    });
    setOrders((current) => [order, ...current.filter((entry) => entry.id !== order.id)]);
    if (paymentMethod === "Cash on delivery") clearCart();
    return order;
  }, [cart, clearCart]);

  const confirmPayment = useCallback(async (orderId, paymentResponse) => {
    const order = await apiRequest(`/orders/${encodeURIComponent(orderId)}/payment/verify`, {
      method: "POST",
      body: paymentResponse,
    });
    setOrders((current) => [order, ...current.filter((entry) => entry.id !== order.id)]);
    if (order.paymentStatus === "paid" && order.status !== "cancelled") clearCart();
    return order;
  }, [clearCart]);

  const updateOrderStatus = useCallback(async (orderId, status, staffAction = false) => {
    const order = staffAction
      ? await apiRequest(`/staff/orders/${encodeURIComponent(orderId)}/status`, { method: "PATCH", body: { status } })
      : await apiRequest(`/orders/${encodeURIComponent(orderId)}/cancel`, { method: "PATCH" });
    setOrders((current) => current.map((entry) => entry.id === order.id ? order : entry));
    return order;
  }, []);

  const updateStaffRestaurant = useCallback(async (restaurantId, changes) => {
    await apiRequest(`/staff/restaurants/${encodeURIComponent(restaurantId)}`, { method: "PATCH", body: changes });
    setRestaurantData((current) => current.map((entry) => entry.id === restaurantId ? { ...entry, ...changes } : entry));
  }, []);

  const updateStaffMenuItem = useCallback(async (itemId, changes) => {
    const item = await apiRequest(`/staff/menu/${encodeURIComponent(itemId)}`, { method: "PATCH", body: changes });
    setRestaurantData((current) => current.map((restaurant) => ({
      ...restaurant,
      menu: restaurant.menu.map((entry) => entry.id === item.id ? item : entry),
    })));
    return item;
  }, []);

  const updateAdminRestaurant = useCallback(async (restaurantId, changes) => {
    await apiRequest(`/admin/restaurants/${encodeURIComponent(restaurantId)}`, { method: "PATCH", body: changes });
    await loadCatalog();
  }, [loadCatalog]);

  const createAdminRestaurant = useCallback(async (restaurant) => {
    await apiRequest("/admin/restaurants", { method: "POST", body: restaurant });
    await loadCatalog();
  }, [loadCatalog]);

  const deleteAdminRestaurant = useCallback(async (restaurantId) => {
    await apiRequest(`/admin/restaurants/${encodeURIComponent(restaurantId)}`, { method: "DELETE" });
    await loadCatalog();
  }, [loadCatalog]);

  const createAdminOffer = useCallback(async (offer) => {
    await apiRequest("/admin/offers", { method: "POST", body: offer });
    await loadCatalog();
  }, [loadCatalog]);

  const value = useMemo(() => ({
    profile, isAuthenticated, authReady, access, cart, orders, restaurantData, promotions, notice,
    authenticate, updateProfile, logout, loadCatalog, loadOrders, addToCart, changeQuantity, setInstructions,
    clearCart, placeOrder, confirmPayment, updateOrderStatus, updateStaffRestaurant, updateStaffMenuItem,
    updateAdminRestaurant, createAdminRestaurant, deleteAdminRestaurant, createAdminOffer, notify,
  }), [
    profile, isAuthenticated, authReady, access, cart, orders, restaurantData, promotions, notice, authenticate,
    updateProfile, logout, loadCatalog, loadOrders, addToCart, changeQuantity, setInstructions, clearCart, placeOrder,
    confirmPayment, updateOrderStatus, updateStaffRestaurant, updateStaffMenuItem, updateAdminRestaurant,
    createAdminRestaurant, deleteAdminRestaurant, createAdminOffer, notify,
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used inside AppProvider.");
  return context;
}
