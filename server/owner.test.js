import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import dotenv from "dotenv";
import express from "express";
import pg from "pg";
import { createOwnerRouter } from "./owner.js";
import { createPayoutRouter } from "./payout.js";
import { createRegistrationRouter } from "./registration.js";

test("owner endpoints enforce restaurant assignment and persist changes", { skip: process.env.HB_OWNER_INTEGRATION_TESTS !== "1" }, async (t) => {
  dotenv.config({ path: ".env.local", quiet: true });
  assert.ok(process.env.DATABASE_URL, "DATABASE_URL is required for the isolated integration test");
  const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const schema = `owner_test_${randomUUID().replaceAll("-", "")}`;
  let pool;
  let server;
  let created = false;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
    await pool.query(await readFile(new URL("./schema.sql", import.meta.url), "utf8"));
    await pool.query("INSERT INTO users (firebase_uid,phone,name,email,college,hostel_type,block,room) VALUES ('owner-a','9999999991','A','a@example.test','A','A','A','A'),('owner-b','9999999992','B','b@example.test','B','B','B','B')");
    await pool.query("INSERT INTO restaurants (id,name) VALUES ('a','Kitchen A'),('b','Kitchen B')");
    await pool.query("INSERT INTO staff_assignments VALUES ('owner-a','a'),('owner-b','b')");
    await pool.query(`INSERT INTO orders (id,user_uid,restaurant_id,restaurant_name,profile,items,subtotal,total,payment_method,payment_status,status)
      VALUES ('cash-order','owner-a','a','Kitchen A','{}','[]',90,90,'Cash on delivery','pay_on_delivery','placed'),
             ('paid-order','owner-a','a','Kitchen A','{}','[]',90,90,'UPI','paid','placed'),
             ('legacy-order','owner-a','a','Kitchen A','{}','[]',90,90,'Cash on delivery','pay_on_delivery','accepted')`);
    await t.test("migrates whole-rupee totals without changing historical orders", async () => {
      await pool.query("ALTER TABLE orders ALTER COLUMN total TYPE INTEGER");
      await pool.query(await readFile(new URL("./schema.sql", import.meta.url), "utf8"));
      await pool.query(await readFile(new URL("./schema.sql", import.meta.url), "utf8"));
      const { rows } = await pool.query("SELECT total, food_gst_paise, platform_fee_paise, platform_gst_paise FROM orders WHERE id='legacy-order'");
      assert.deepEqual(rows[0], { total: "90.00", food_gst_paise: null, platform_fee_paise: null, platform_gst_paise: null });
    });
    const app = express();
    app.use(express.json({ limit: "64kb" }));
    const authenticate = (req, res, next) => {
      if (!req.get("x-test-user")) return res.status(401).json({ error: "Authentication required" });
      req.identity = { uid: req.get("x-test-user"), phone_number: req.get("x-test-phone") || "" };
      next();
    };
    const endpoint = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
    const loadOrders = async (_where, values) => (await pool.query("SELECT * FROM orders WHERE id=$1", values)).rows;
    app.use("/api", createOwnerRouter({ pool, authenticate, endpoint, loadOrders }));
    app.use("/api", createRegistrationRouter({
      pool, authenticate, endpoint,
      mapProfile: (row) => ({ id: row.firebase_uid, phone: row.phone, college: row.college }),
    }));
    app.use((error, _req, res, _next) => res.status(error.status || (error.code === "23505" ? 409 : 500)).json({ error: error.message }));
    server = await new Promise((resolve) => { const instance = app.listen(0, "127.0.0.1", () => resolve(instance)); });
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const request = (path, user, method = "GET", body, type = "application/json") => fetch(`${base}${path}`, {
      method,
      headers: { ...(user ? { "x-test-user": user } : {}), ...(body ? { "content-type": type } : {}) },
      body: body && type === "application/json" ? JSON.stringify(body) : body,
    });

    await t.test("verified owners register a restaurant for one campus without changing existing student details", async () => {
      const body = { ownerName: "Owner C", email: "owner@example.test", restaurantName: "Campus Kitchen", campus: "ICFAI Hyd" };
      const register = (user, phone, data = body) => fetch(`${base}/restaurants/register`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(user ? { "x-test-user": user } : {}), ...(phone ? { "x-test-phone": phone } : {}) },
        body: JSON.stringify(data),
      });
      assert.equal((await register(null, null)).status, 401);
      assert.equal((await register("owner-c", null)).status, 400);
      assert.equal((await register("owner-c", "+19999999993")).status, 400);
      assert.equal((await register("owner-c", "+919999999993", { ...body, campus: "Unknown" })).status, 400);
      const created = await register("owner-c", "+919999999993");
      assert.equal(created.status, 201);
      const result = await created.json();
      assert.equal(result.profile.college, "ICFAI Hyd");
      const restaurant = await pool.query("SELECT campus, open FROM restaurants WHERE id=$1", [result.restaurantId]);
      assert.deepEqual(restaurant.rows[0], { campus: "ICFAI Hyd", open: false });
      assert.equal((await pool.query("SELECT 1 FROM staff_assignments WHERE firebase_uid=$1 AND restaurant_id=$2", ["owner-c", result.restaurantId])).rowCount, 1);
      assert.equal((await register("owner-c", "+919999999993")).status, 409);

      await pool.query("INSERT INTO users (firebase_uid,phone,name,email,college,hostel_type,block,room) VALUES ('student','9999999994','Student','student@example.test','GITAM University Hyderabad','Boys hostel','A','10')");
      const existing = await register("student", "+919999999994");
      assert.equal(existing.status, 201);
      const profile = (await existing.json()).profile;
      assert.equal(profile.college, "GITAM University Hyderabad");
      const user = await pool.query("SELECT name, block, room FROM users WHERE firebase_uid='student'");
      assert.deepEqual(user.rows[0], { name: "Student", block: "A", room: "10" });
      const duplicatePhone = await register("other", "+919999999994");
      assert.equal(duplicatePhone.status, 409);
      assert.equal((await pool.query("SELECT 1 FROM users WHERE firebase_uid='other'")).rowCount, 0);
      const simultaneous = await Promise.all([register("owner-d", "+919999999995"), register("owner-d", "+919999999995")]);
      assert.deepEqual(simultaneous.map((response) => response.status).sort(), [201, 409]);
      assert.equal((await pool.query("SELECT 1 FROM staff_assignments WHERE firebase_uid='owner-d'")).rowCount, 1);
    });

    await t.test("payout requests enforce balances, authorization and manual decisions", async () => {
      dotenv.config({ path: ".env.local", quiet: true });
      assert.ok(process.env.DATABASE_URL, "DATABASE_URL is required for the isolated integration test");
      const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      const schema = `payout_test_${randomUUID().replaceAll("-", "")}`;
      let pool;
      let server;
      let created = false;
      try {
        await admin.query(`CREATE SCHEMA "${schema}"`);
        created = true;
        pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
        await pool.query(await readFile(new URL("./schema.sql", import.meta.url), "utf8"));
        await pool.query("INSERT INTO users (firebase_uid,phone,name,email,college,hostel_type,block,room) VALUES ('owner-a','9999999991','A','a@example.test','A','A','A','A'),('admin','9999999992','Admin','b@example.test','B','B','B','B'),('other','9999999993','Other','c@example.test','C','C','C','C')");
        await pool.query("INSERT INTO restaurants (id,name) VALUES ('a','Kitchen A'),('b','Kitchen B')");
        await pool.query("INSERT INTO staff_assignments VALUES ('owner-a','a'),('other','b')");
        await pool.query(`INSERT INTO orders (id,user_uid,restaurant_id,restaurant_name,profile,items,subtotal,total,payment_method,payment_status,status)
          VALUES ('online','owner-a','a','Kitchen A','{}','[]',120,100,'UPI','paid','delivered'),
                 ('cod','owner-a','a','Kitchen A','{}','[]',25,25,'Cash on delivery','pay_on_delivery','delivered'),
                 ('unpaid','owner-a','a','Kitchen A','{}','[]',100,100,'UPI','pending','delivered'),
                 ('rejected','owner-a','a','Kitchen A','{}','[]',100,100,'UPI','paid','rejected'),
                 ('pending-cod','owner-a','a','Kitchen A','{}','[]',500,500,'Cash on delivery','pay_on_delivery','placed')`);
        const app = express();
        app.use(express.json());
        const authenticate = (req, res, next) => {
          if (!req.get("x-test-user")) return res.status(401).json({ error: "Authentication required" });
          req.identity = { uid: req.get("x-test-user") };
          next();
        };
        const endpoint = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
        app.use("/api", createPayoutRouter({ pool, authenticate, endpoint, isAdmin: (uid) => uid === "admin" }));
        app.use((error, _req, res, _next) => res.status(500).json({ error: error.message }));
        server = await new Promise((resolve) => { const instance = app.listen(0, "127.0.0.1", () => resolve(instance)); });
        const base = `http://127.0.0.1:${server.address().port}/api`;
        const request = (path, user, method = "GET", body) => fetch(`${base}${path}`, {
          method, headers: { ...(user ? { "x-test-user": user } : {}), ...(body ? { "content-type": "application/json" } : {}) },
          body: body ? JSON.stringify(body) : undefined,
        });
        const path = "/staff/restaurants/a/payouts";
        assert.equal((await request(path, null)).status, 401);
        assert.equal((await request(path, "other")).status, 404);
        assert.equal((await request(path, "other", "POST", { amountPaise: 100 })).status, 404);
        assert.equal((await request("/admin/payouts", "owner-a")).status, 403);
        let data = await (await request(path, "owner-a")).json();
        assert.deepEqual(data.balance, { onlineNetPaise: 9000, codCommissionPaise: 250, reservedPaise: 0, balancePaise: 8750, availablePaise: 8750 });
        assert.equal((await request(path, "owner-a", "POST", { amountPaise: 0 })).status, 400);
        assert.equal((await request(path, "owner-a", "POST", { amountPaise: 8751 })).status, 409);
        const simultaneous = await Promise.all([request(path, "owner-a", "POST", { amountPaise: 2000 }), request(path, "owner-a", "POST", { amountPaise: 2000 })]);
        assert.deepEqual(simultaneous.map((response) => response.status).sort(), [201, 409]);
        const first = await simultaneous.find((response) => response.status === 201).json();
        data = await (await request(path, "owner-a")).json();
        assert.equal(data.balance.availablePaise, 6750);
        await pool.query("UPDATE orders SET status='delivered', total=1000 WHERE id='pending-cod'");
        const pendingAdminRequests = await (await request("/admin/payouts", "admin")).json();
        assert.equal(pendingAdminRequests[0].balance.balancePaise, -3250);
        await pool.query("UPDATE orders SET status='placed', total=500 WHERE id='pending-cod'");
        assert.equal((await request(`/admin/payouts/${first.id}`, "owner-a", "PATCH", { status: "paid" })).status, 403);
        assert.equal((await request(`/admin/payouts/${first.id}`, "admin", "PATCH", { status: "rejected" })).status, 200);
        assert.equal((await request(`/admin/payouts/${first.id}`, "admin", "PATCH", { status: "paid" })).status, 409);
        assert.equal((await (await request(path, "owner-a")).json()).balance.availablePaise, 8750);
        const second = await (await request(path, "owner-a", "POST", { amountPaise: 5000 })).json();
        assert.equal((await request(`/admin/payouts/${second.id}`, "admin", "PATCH", { status: "paid" })).status, 200);
        assert.equal((await (await request(path, "owner-a")).json()).balance.availablePaise, 3750);
        const adminRequests = await (await request("/admin/payouts", "admin")).json();
        assert.equal(adminRequests.length, 2);
        assert.equal(adminRequests.find((entry) => entry.id === second.id).status, "paid");
        await pool.query("UPDATE orders SET status='delivered' WHERE id='pending-cod'");
        data = await (await request(path, "owner-a")).json();
        assert.equal(data.balance.balancePaise, -1250);
        assert.equal(data.balance.availablePaise, 0);
        assert.equal((await request(path, "owner-a", "POST", { amountPaise: 1 })).status, 409);
        await pool.query(`INSERT INTO orders (id,user_uid,restaurant_id,restaurant_name,profile,items,subtotal,discount,total,
          food_gst_paise,platform_fee_paise,platform_gst_paise,payment_method,payment_status,status)
          VALUES ('new-online','owner-a','a','Kitchen A','{}','[]',100,20,94.62,400,900,162,'UPI','paid','delivered'),
                 ('new-cod','owner-a','a','Kitchen A','{}','[]',100,20,94.62,400,900,162,'Cash on delivery','pay_on_delivery','delivered')`);
        data = await (await request(path, "owner-a")).json();
        assert.deepEqual(data.balance, { onlineNetPaise: 16600, codCommissionPaise: 7112, reservedPaise: 5000, balancePaise: 4488, availablePaise: 4488 });
        await pool.query(`INSERT INTO orders (id,user_uid,restaurant_id,restaurant_name,profile,items,subtotal,discount,total,
          food_gst_paise,platform_fee_paise,platform_gst_paise,payment_method,payment_status,status)
          VALUES ('fee-online','owner-a','a','Kitchen A','{}','[]',100,20,85,0,500,0,'UPI','paid','delivered'),
                 ('fee-cod','owner-a','a','Kitchen A','{}','[]',100,20,85,0,500,0,'Cash on delivery','pay_on_delivery','delivered')`);
        data = await (await request(path, "owner-a")).json();
        assert.deepEqual(data.balance, { onlineNetPaise: 23800, codCommissionPaise: 8412, reservedPaise: 5000, balancePaise: 10388, availablePaise: 10388 });
      } finally {
        if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
        if (pool) await pool.end();
        if (created) await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        await admin.end();
      }
    });
    const item = { name: "Rice", description: "", price: 90, category: "Meals", veg: true, preparationMinutes: 10 };
    const statusPath = "/staff/orders/cash-order/status";
    assert.equal((await request("/order-decisions", null)).status, 401);
    assert.deepEqual(await (await request("/order-decisions", "owner-a")).json(), []);
    assert.equal((await request(statusPath, "owner-b", "PATCH", { status: "accepted" })).status, 404);
    assert.equal((await request(statusPath, "owner-a", "PATCH", { status: "delivered" })).status, 409);
    const accepted = await request(statusPath, "owner-a", "PATCH", { status: "accepted" });
    assert.equal(accepted.status, 200);
    assert.equal((await accepted.json()).status, "preparing");
    assert.equal((await pool.query("SELECT status FROM orders WHERE id='cash-order'")).rows[0].status, "preparing");
    assert.equal((await request(statusPath, "owner-a", "PATCH", { status: "accepted" })).status, 409);
    assert.equal((await request("/staff/orders/legacy-order/status", "owner-a", "PATCH", { status: "ready" })).status, 200);
    for (const status of ["ready", "delivered"]) {
      assert.equal((await request(statusPath, "owner-a", "PATCH", { status })).status, 200);
    }
    assert.equal((await request("/staff/orders/paid-order/status", "owner-a", "PATCH", { status: "rejected" })).status, 200);
    const rejected = await pool.query("SELECT status, payment_status FROM orders WHERE id='paid-order'");
    assert.deepEqual(rejected.rows[0], { status: "rejected", payment_status: "refund_required" });
    const decisions = await (await request("/order-decisions", "owner-a")).json();
    assert.deepEqual(decisions.map(({ orderId, decision, paymentStatus }) => ({ orderId, decision, paymentStatus })), [
      { orderId: "cash-order", decision: "accepted", paymentStatus: "pay_on_delivery" },
      { orderId: "paid-order", decision: "rejected", paymentStatus: "refund_required" },
    ]);
    assert.deepEqual(await (await request("/order-decisions", "owner-b")).json(), []);
    assert.equal((await request("/order-decisions/cash-order/read", "owner-b", "PATCH")).status, 404);
    assert.equal((await request("/order-decisions/cash-order/read", "owner-a", "PATCH")).status, 204);
    assert.equal((await request("/order-decisions/cash-order/read", "owner-a", "PATCH")).status, 204);
    assert.deepEqual((await (await request("/order-decisions", "owner-a")).json()).map((entry) => entry.orderId), ["paid-order"]);
    assert.equal((await request("/staff/restaurants/a/menu", null, "POST", item)).status, 401);
    assert.equal((await request("/staff/restaurants/b/menu", "owner-a", "POST", item)).status, 404);
    assert.equal((await request("/staff/restaurants/a/menu", "owner-a", "POST", { ...item, price: -1 })).status, 400);
    const createdItem = await request("/staff/restaurants/a/menu", "owner-a", "POST", item);
    assert.equal(createdItem.status, 201);
    const { id } = await createdItem.json();
    assert.equal((await request(`/staff/menu/${id}`, "owner-b", "PUT", { ...item, price: 120 })).status, 404);
    assert.equal((await request(`/staff/menu/${id}`, "owner-a", "PUT", { ...item, price: 120 })).status, 200);
    const image = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
    assert.equal((await request(`/staff/menu/${id}/image`, "owner-b", "POST", image, "image/png")).status, 404);
    const uploaded = await request(`/staff/menu/${id}/image`, "owner-a", "POST", image, "image/png");
    assert.equal(uploaded.status, 200);
    const imagePath = (await uploaded.json()).image.replace("/api", "");
    assert.deepEqual(Buffer.from(await (await request(imagePath)).arrayBuffer()), image);
    const profile = {
      name: "Updated Kitchen", phone: "", email: "", address: "", location: "", description: "",
      openingTime: "09:00", closingTime: "22:00", operatingDays: ["Monday"], cuisines: ["Meals"],
      shopNumber: "A-12", fssaiNumber: "12345678901234", panNumber: "ABCDE1234F",
      bankAccountHolder: "Updated Kitchen", bankAccountNumber: "123456789012", bankIfsc: "SBIN0001234",
    };
    assert.equal((await request("/staff/restaurants/a/profile", "owner-b", "PUT", profile)).status, 404);
    assert.equal((await request("/staff/restaurants/a/profile", "owner-a", "PUT", profile)).status, 200);
    assert.equal((await request(`/staff/menu/${id}`, "owner-b", "DELETE")).status, 404);
    assert.equal((await request(`/staff/menu/${id}`, "owner-a", "DELETE")).status, 204);
    const saved = await pool.query("SELECT price, deleted, available FROM menu_items WHERE id=$1", [id]);
    assert.deepEqual(saved.rows[0], { price: 120, deleted: true, available: false });
  } finally {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    if (pool) await pool.end();
    if (created) await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.end();
  }
});
