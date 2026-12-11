import assert from "node:assert/strict";
import test from "node:test";
import { newPendingOrders, playOrderSound } from "./orderAlerts.js";

test("alerts once for each pending order, including orders arriving after payment", () => {
  const seen = new Set(["old"]);
  const orders = [
    { id: "old", status: "placed" }, { id: "new", status: "placed" },
    { id: "paid-later", status: "pending-payment" }, { id: "done", status: "delivered" },
  ];
  assert.deepEqual(newPendingOrders(orders, seen).map((order) => order.id), ["new"]);
  seen.add("new");
  assert.deepEqual(newPendingOrders(orders, seen), []);
  orders[2].status = "placed";
  assert.deepEqual(newPendingOrders(orders, seen).map((order) => order.id), ["paid-later"]);
});

test("plays an attention-grabbing pattern without overlapping tones and reports suspended audio", () => {
  const frequencies = [];
  const sounds = [];
  const levels = [];
  const oscillators = [];
  const context = {
    state: "running", currentTime: 5, destination: {},
    createOscillator() {
      const oscillator = { frequency: {}, connect() {}, start(time) { sounds.push(["start", time]); }, stop(time) { sounds.push(["stop", time]); } };
      frequencies.push(oscillator.frequency);
      oscillators.push(oscillator);
      return oscillator;
    },
    createGain() { return { gain: { setValueAtTime(value) { levels.push(value); }, exponentialRampToValueAtTime(value) { levels.push(value); } }, connect() {} }; },
  };
  const end = playOrderSound(context);
  assert.deepEqual(frequencies.map((frequency) => frequency.value), [960, 720, 960, 720]);
  assert.ok(oscillators.every((oscillator) => oscillator.type === "triangle"));
  assert.equal(Math.max(...levels), 0.32);
  assert.ok(end <= context.currentTime + 1);
  for (let index = 0; index < sounds.length; index += 2) {
    assert.equal(sounds[index][0], "start");
    assert.equal(sounds[index + 1][0], "stop");
    assert.ok(sounds[index + 1][1] > sounds[index][1]);
    if (index + 2 < sounds.length) assert.ok(sounds[index + 1][1] < sounds[index + 2][1]);
  }
  context.state = "suspended";
  assert.throws(() => playOrderSound(context), /paused/);
});
