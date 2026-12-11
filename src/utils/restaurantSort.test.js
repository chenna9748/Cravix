import assert from "node:assert/strict";
import test from "node:test";
import { sortRestaurants } from "./restaurantSort.js";

test("recommended order puts open restaurants first without changing the order within each group", () => {
  const restaurants = [
    { id: "closed-1", open: false, rating: 5 },
    { id: "open-1", open: true, rating: 3 },
    { id: "closed-2", open: false, rating: 4 },
    { id: "open-2", open: true, rating: 4 },
  ];
  assert.deepEqual(sortRestaurants(restaurants, "recommended").map((restaurant) => restaurant.id), [
    "open-1", "open-2", "closed-1", "closed-2",
  ]);
  assert.equal(restaurants[0].id, "closed-1");
});

test("rating sort ranks open restaurants above closed restaurants and sorts each group by rating", () => {
  const restaurants = [
    { id: "closed-low", open: false, rating: 3 },
    { id: "closed-high", open: false, rating: 5 },
    { id: "open-low", open: true, rating: 2 },
    { id: "open-high", open: true, rating: 4 },
  ];
  assert.deepEqual(sortRestaurants(restaurants, "rating").map((restaurant) => restaurant.id), [
    "open-high", "open-low", "closed-high", "closed-low",
  ]);
});
