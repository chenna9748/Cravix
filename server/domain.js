import { randomInt, randomUUID } from "node:crypto";

export function createOrderId() {
  const suffix = String(randomInt(10000)).padStart(4, "0");
  return `HB-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 6).toUpperCase()}-${suffix}`;
}

export function toClientMenuItem(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    price: row.price,
    category: row.category,
    veg: row.veg,
    image: row.image,
    bestseller: row.bestseller,
    available: row.available,
    preparationMinutes: row.preparation_minutes,
  };
}

export function toClientOrderStatus(status) {
  return status === "accepted" ? "preparing" : status;
}

export function assertRestaurantCampus(restaurant, college) {
  if (restaurant.campus !== college) {
    throw Object.assign(new Error("This restaurant does not deliver to your campus."), { status: 409 });
  }
}

export function assertCashOnDelivery(paymentMethod) {
  if (paymentMethod !== "Cash on delivery") {
    throw Object.assign(new Error("Only cash on delivery is available for new orders."), { status: 400 });
  }
}

export function priceCart(requestedItems, menuRows) {
  const menuById = new Map(menuRows.map((item) => [item.id, item]));
  if (requestedItems.length !== menuRows.length) {
    throw Object.assign(new Error("One or more selected dishes are unavailable. Refresh the menu and try again."), { status: 409 });
  }
  const items = requestedItems.map(({ itemId, quantity }) => {
    const menuItem = menuById.get(itemId);
    if (!menuItem || !menuItem.available) {
      throw Object.assign(new Error("One or more selected dishes are unavailable. Refresh the menu and try again."), { status: 409 });
    }
    return { item: toClientMenuItem(menuItem), quantity };
  });
  return {
    items,
    subtotal: items.reduce((sum, line) => sum + line.item.price * line.quantity, 0),
  };
}

export function calculateDiscount(offer, subtotal) {
  if (subtotal < offer.minimum) {
    throw Object.assign(new Error(`This coupon requires a food total of at least ₹${offer.minimum}.`), { status: 400 });
  }

  return offer.discount_type === "percent"
    ? Math.min(Math.round(subtotal * offer.amount / 100), offer.cap || subtotal)
    : Math.min(offer.amount, subtotal);
}

export function assertCouponTerms(offer, expected) {
  if (!expected) return;
  if (offer.discount_type !== expected.discountType || offer.amount !== expected.amount
    || offer.minimum !== expected.minimum || (offer.cap ?? null) !== expected.cap) {
    throw Object.assign(new Error("Coupon terms changed. Refresh checkout and review the offer before ordering."), { status: 409 });
  }
}
