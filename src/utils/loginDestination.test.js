import assert from "node:assert/strict";
import test from "node:test";
import { customerLoginDestination } from "./loginDestination.js";

test("customer login goes home instead of returning to a profile or delivery editor", () => {
  for (const path of ["/profile", "/profile/edit", "/profile/?tab=details", "/PROFILE#details", "/delivery/edit"]) {
    assert.equal(customerLoginDestination(path), "/");
  }
});

test("customer login preserves other local destinations and rejects invalid return paths", () => {
  assert.equal(customerLoginDestination("/restaurants?q=pizza"), "/restaurants?q=pizza");
  assert.equal(customerLoginDestination("/checkout"), "/checkout");
  assert.equal(customerLoginDestination("//example.com"), "/");
  assert.equal(customerLoginDestination(undefined), "/");
});
