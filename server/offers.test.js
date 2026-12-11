import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import dotenv from "dotenv";
import express from "express";
import pg from "pg";
import { calculateDiscount } from "./domain.js";
import { createOfferRouter } from "./offers.js";

test("administrators can update and delete offers", { skip: process.env.HB_OFFER_INTEGRATION_TESTS !== "1" }, async () => {
  dotenv.config({ path: ".env.local", quiet: true });
  assert.ok(process.env.DATABASE_URL, "DATABASE_URL is required for the isolated integration test");
  const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const schema = `offer_test_${randomUUID().replaceAll("-", "")}`;
  let pool;
  let server;
  let created = false;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
    await pool.query(`CREATE TABLE offers (
      code TEXT PRIMARY KEY, title TEXT NOT NULL, detail TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'admin', discount_type TEXT NOT NULL,
      amount INTEGER NOT NULL, minimum INTEGER NOT NULL, cap INTEGER, active BOOLEAN NOT NULL DEFAULT TRUE
    )`);
    await pool.query(`INSERT INTO offers (code, title, detail, discount_type, amount, minimum, cap)
      VALUES ('HOSTEL10', 'Old title', 'Old detail', 'percent', 10, 199, 60),
             ('FIRSTBITE', 'Welcome', 'Old detail', 'fixed', 40, 199, NULL)`);
    const app = express();
    app.use(express.json());
    const authenticate = (req, res, next) => {
      if (!req.get("x-test-user")) return res.status(401).json({ error: "Authentication required" });
      req.identity = { uid: req.get("x-test-user") };
      next();
    };
    const endpoint = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
    app.use("/api", createOfferRouter({ pool, authenticate, endpoint, isAdmin: (uid) => uid === "admin" }));
    server = await new Promise((resolve) => { const instance = app.listen(0, "127.0.0.1", () => resolve(instance)); });
    const update = (code, user, body) => fetch(`http://127.0.0.1:${server.address().port}/api/admin/offers/${code}`, {
      method: "PATCH", headers: { "content-type": "application/json", ...(user ? { "x-test-user": user } : {}) }, body: JSON.stringify(body),
    });
    const remove = (code, user) => fetch(`http://127.0.0.1:${server.address().port}/api/admin/offers/${code}`, {
      method: "DELETE", headers: user ? { "x-test-user": user } : {},
    });
    const create = (user, body) => fetch(`http://127.0.0.1:${server.address().port}/api/admin/offers`, {
      method: "POST", headers: { "content-type": "application/json", ...(user ? { "x-test-user": user } : {}) }, body: JSON.stringify(body),
    });
    const valid = { title: "Revised discount", discountType: "percent", amount: 15, minimum: 200, cap: 70 };
    assert.equal((await update("HOSTEL10", null, valid)).status, 401);
    assert.equal((await update("HOSTEL10", "student", valid)).status, 403);
    assert.equal((await update("HOSTEL10", "admin", { ...valid, amount: 101 })).status, 400);
    assert.equal((await update("HOSTEL10", "admin", { ...valid, discountType: "fixed" })).status, 400);
    assert.equal((await update("HOSTEL10", "admin", { ...valid, code: "NEWCODE" })).status, 400);
    assert.equal((await update("UNKNOWN", "admin", valid)).status, 404);
    assert.equal((await update("HOSTEL10", "admin", valid)).status, 200);
    const offer = (await pool.query("SELECT * FROM offers WHERE code = 'HOSTEL10'")).rows[0];
    assert.equal(offer.detail, "15% off · up to ₹70 · minimum order ₹200");
    assert.equal(calculateDiscount(offer, 1000), 70);
    assert.throws(() => calculateDiscount(offer, 199), { status: 400 });
    assert.equal((await update("FIRSTBITE", "admin", { title: "First order", discountType: "fixed", amount: 50, minimum: 0, cap: null })).status, 200);
    assert.equal((await pool.query("SELECT detail FROM offers WHERE code = 'FIRSTBITE'")).rows[0].detail, "₹50 off · first order only");
    const recreated = { code: "HOSTEL10", title: "New offer", amount: 25, minimum: 100 };
    assert.equal((await create("admin", recreated)).status, 409);
    assert.equal((await remove("HOSTEL10", null)).status, 401);
    assert.equal((await remove("HOSTEL10", "student")).status, 403);
    assert.equal((await remove("HOSTEL10", "admin")).status, 204);
    assert.equal((await pool.query("SELECT active FROM offers WHERE code = 'HOSTEL10'")).rows[0].active, false);
    assert.equal((await remove("HOSTEL10", "admin")).status, 404);
    assert.equal((await update("HOSTEL10", "admin", valid)).status, 404);
    assert.equal((await create("admin", recreated)).status, 201);
    assert.deepEqual((await pool.query("SELECT active, title, discount_type, amount, minimum, cap FROM offers WHERE code = 'HOSTEL10'")).rows[0],
      { active: true, title: "New offer", discount_type: "fixed", amount: 25, minimum: 100, cap: null });
    assert.equal((await create("admin", recreated)).status, 409);
  } finally {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    if (pool) await pool.end();
    if (created) await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.end();
  }
});
