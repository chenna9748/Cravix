import assert from "node:assert/strict";
import test from "node:test";
import { assertCashOnDelivery, assertCouponTerms, assertRestaurantCampus, calculateDiscount, createOrderId, priceCart, toClientOrderStatus } from "./domain.js";
import { restaurantsForCampus } from "../src/data/campuses.js";
import { calculateOrderCharges } from "../src/utils/pricing.js";
import { firebaseAuthenticationError } from "./firebase.js";
import { createDatabasePool } from "./database.js";

const menu = [
  { id: "dish-a", name: "Paneer", description: "Spicy", price: 150, category: "Starters", veg: true, image: "/paneer.jpg", bestseller: true, available: true },
  { id: "dish-b", name: "Rice", description: "Hot", price: 80, category: "Meals", veg: true, image: "/rice.jpg", bestseller: false, available: true },
];

test("distinguishes invalid Firebase sessions from server authentication failures", () => {
  for (const code of ["auth/id-token-expired", "auth/id-token-revoked", "auth/invalid-id-token", "auth/argument-error"]) {
    const error = firebaseAuthenticationError({ code });
    assert.equal(error.status, 401);
    assert.match(error.message, /Verify your phone number again/);
  }
  for (const cause of [{ code: "auth/insufficient-permission" }, new Error("Missing Firebase configuration")]) {
    const error = firebaseAuthenticationError(cause);
    assert.equal(error.status, 503);
    assert.match(error.message, /temporarily unavailable/);
    assert.equal(error.cause, cause);
  }
});

test("idle database connection errors are logged without crashing the API", async () => {
  const pool = createDatabasePool("postgresql://localhost/test");
  const originalError = console.error;
  const messages = [];
  console.error = (...args) => messages.push(args);
  try {
    assert.doesNotThrow(() => pool.emit("error", new Error("read ECONNRESET")));
    assert.deepEqual(messages, [["Unexpected idle database connection error:", "read ECONNRESET"]]);
  } finally {
    console.error = originalError;
    await pool.end();
  }
});

test("new orders allow only cash on delivery", () => {
  assert.doesNotThrow(() => assertCashOnDelivery("Cash on delivery"));
  assert.throws(() => assertCashOnDelivery("UPI"), { status: 400, message: "Only cash on delivery is available for new orders." });
});

test("restaurant listings and orders are restricted to the student's campus", () => {
  const restaurants = [{ id: "gitam", campus: "GITAM University Hyderabad" }, { id: "icfai", campus: "ICFAI Hyd" }];
  assert.deepEqual(restaurantsForCampus(restaurants, "ICFAI Hyd").map((restaurant) => restaurant.id), ["icfai"]);
  assert.deepEqual(restaurantsForCampus(restaurants, "GITAM University Hyderabad").map((restaurant) => restaurant.id), ["gitam"]);
  assert.deepEqual(restaurantsForCampus(restaurants, "").map((restaurant) => restaurant.id), []);
  assert.doesNotThrow(() => assertRestaurantCampus(restaurants[1], "ICFAI Hyd"));
  assert.throws(() => assertRestaurantCampus(restaurants[0], "ICFAI Hyd"), { status: 409 });
});

test("new order IDs end in four digits and fit the payment receipt limit", () => {
  for (let i = 0; i < 1000; i += 1) {
    const id = createOrderId();
    assert.match(id, /^HB-[A-Z0-9]+-[A-F0-9]{6}-[0-9]{4}$/);
    assert.ok(id.length <= 40);
  }
});

test("legacy accepted orders are shown as preparing without changing other statuses", () => {
  assert.equal(toClientOrderStatus("accepted"), "preparing");
  assert.equal(toClientOrderStatus("placed"), "placed");
  assert.equal(toClientOrderStatus("rejected"), "rejected");
});

test("prices order lines from database menu values, not client-supplied prices", () => {
  const result = priceCart([{ itemId: "dish-a", quantity: 2 }], menu.slice(0, 1));
  assert.equal(result.subtotal, 300);
  assert.equal(result.items[0].item.price, 150);
});

test("rejects unavailable or unknown menu items", () => {
  assert.throws(() => priceCart([{ itemId: "missing", quantity: 1 }], []), { status: 409 });
  assert.throws(() => priceCart([{ itemId: "dish-a", quantity: 1 }], [{ ...menu[0], available: false }]), { status: 409 });
});

test("caps percentage discounts and never discounts beyond the food subtotal", () => {
  assert.equal(calculateDiscount({ discount_type: "percent", amount: 25, cap: 60, minimum: 100 }, 500), 60);
  assert.equal(calculateDiscount({ discount_type: "fixed", amount: 300, minimum: 100 }, 200), 200);
});

test("adds only the five-rupee platform fee after discounts", () => {
  assert.deepEqual(calculateOrderCharges(100, 20), {
    foodGstPaise: 0, platformFeePaise: 500, platformGstPaise: 0, totalPaise: 8500,
  });
  assert.equal(calculateOrderCharges(1).totalPaise, 600);
  assert.equal(calculateOrderCharges(100, 100).totalPaise, 500);
});

test("rejects coupons below their server-side minimum", () => {
  assert.throws(
    () => calculateDiscount({ discount_type: "fixed", amount: 50, minimum: 200 }, 199),
    { status: 400 },
  );
});

test("rejects stale coupon terms before charging", () => {
  const offer = { discount_type: "percent", amount: 10, minimum: 199, cap: 60 };
  const terms = { discountType: "percent", amount: 10, minimum: 199, cap: 60 };
  assert.doesNotThrow(() => assertCouponTerms(offer, terms));
  assert.doesNotThrow(() => assertCouponTerms(offer, undefined));
  for (const change of [{ amount: 20 }, { minimum: 200 }, { cap: null }, { discountType: "fixed" }]) {
    assert.throws(() => assertCouponTerms(offer, { ...terms, ...change }), { status: 409 });
  }
});
