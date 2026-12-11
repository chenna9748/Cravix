import assert from "node:assert/strict";
import test from "node:test";
import { earningsMoney, summarizeEarnings, summarizeRestaurantSales } from "./earnings.js";

test("summarizes delivered final totals by payment method with commission in paise", () => {
  const summary = summarizeEarnings([
    { status: "delivered", paymentMethod: "Cash on delivery", subtotal: 100, total: 99 },
    { status: "delivered", paymentMethod: "UPI", total: 51 },
    { status: "delivered", paymentMethod: "UPI", total: 0 },
    { status: "preparing", paymentMethod: "Cash on delivery", total: 200 },
    { status: "rejected", paymentMethod: "UPI", total: 300 },
    { status: "cancelled", paymentMethod: "UPI", total: 400 },
  ]);
  assert.deepEqual(summary, { sales: 15000, cash: 9900, online: 5100, other: 0, otherOrders: 0, commission: 1500, net: 13500 });
  assert.equal(earningsMoney(990), "₹9.90");
  assert.equal(earningsMoney(summarizeEarnings([{ status: "delivered", paymentMethod: "UPI", total: 1 }]).commission), "₹0.10");
});

test("surfaces unrecognized payment methods instead of treating them as cash or online", () => {
  const summary = summarizeEarnings([{ status: "delivered", paymentMethod: "Other", total: 10 }]);
  assert.deepEqual(summary, { sales: 1000, cash: 0, online: 0, other: 1000, otherOrders: 1, commission: 100, net: 900 });
});

test("new orders exclude platform charges from restaurant net and commission", () => {
  const order = { status: "delivered", paymentMethod: "UPI", subtotal: 100, discount: 20,
    total: 94.62, foodGstPaise: 400, platformFeePaise: 900, platformGstPaise: 162 };
  assert.deepEqual(summarizeEarnings([order]), {
    sales: 9462, cash: 0, online: 9462, other: 0, otherOrders: 0, commission: 800, net: 7600,
  });
  assert.equal(summarizeRestaurantSales([{ ...order, restaurantId: "a", createdAt: new Date().toISOString() }], "a", new Date()).total, 8400);
  const feeOnly = { ...order, total: 85, foodGstPaise: 0, platformFeePaise: 500, platformGstPaise: 0 };
  assert.deepEqual(summarizeEarnings([feeOnly]), {
    sales: 8500, cash: 0, online: 8500, other: 0, otherOrders: 0, commission: 800, net: 7200,
  });
});

test("restaurant sales use delivered orders and local calendar boundaries", () => {
  const order = (restaurantId, status, total, year, month, day, hour = 12) => ({
    restaurantId, status, total, createdAt: new Date(year, month - 1, day, hour).toISOString(),
  });
  const orders = [
    order("a", "delivered", 10, 2026, 12, 31),
    order("a", "delivered", 20, 2026, 12, 28, 0),
    order("a", "delivered", 30, 2027, 1, 3, 23),
    order("a", "delivered", 40, 2026, 12, 27, 23),
    order("a", "delivered", 50, 2027, 1, 4, 0),
    order("a", "cancelled", 100, 2026, 12, 31),
    order("b", "delivered", 200, 2026, 12, 31),
  ];
  assert.deepEqual(summarizeRestaurantSales(orders, "a", new Date(2026, 11, 31)), {
    day: 1000, week: 6000, month: 7000, total: 15000,
  });
  assert.deepEqual(summarizeRestaurantSales(orders, "missing", new Date(2026, 11, 31)), {
    day: 0, week: 0, month: 0, total: 0,
  });
});
