export const storageKeys = {
  profile: "cravix.profile",
  session: "cravix.session",
  cart: "cravix.cart",
  orders: "cravix.orders",
  restaurants: "cravix.restaurants",
  offers: "cravix.offers",
  orderSound: "cravix.ownerOrderSound",
};

export function readStorage(key, fallback) {
  const raw = window.localStorage.getItem(key);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw);
  } catch (error) {
    console.error(`Unable to parse saved app data for "${key}".`, error);
    throw new Error("Some saved app data could not be read. Clear this app's saved data and reload.");
  }
}

export function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error(`Unable to save app data for "${key}".`, error);
    throw new Error("Your browser could not save this change. Check available storage and try again.");
  }
}
