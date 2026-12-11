import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import test from "node:test";
import dotenv from "dotenv";
import express from "express";
import pg from "pg";
import { createPaymentWebhook, expirePendingPayments, recordCapturedPayment } from "./payment.js";

test("payment deadlines and late captures are persisted safely", { skip: process.env.HB_PAYMENT_INTEGRATION_TESTS !== "1" }, async () => {
  dotenv.config({ path: ".env.local", quiet: true });
  assert.ok(process.env.DATABASE_URL, "DATABASE_URL is required for the isolated integration test");
  const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const schema = `payment_test_${randomUUID().replaceAll("-", "")}`;
  let pool;
  let server;
  let created = false;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
    await pool.query(`CREATE TABLE orders (
      id TEXT PRIMARY KEY, user_uid TEXT NOT NULL, total NUMERIC(12, 2) NOT NULL,
      status TEXT NOT NULL, payment_status TEXT NOT NULL, razorpay_order_id TEXT UNIQUE,
      razorpay_payment_id TEXT, payment_expires_at TIMESTAMPTZ, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW()
    )`);
    await pool.query(`INSERT INTO orders (id, user_uid, total, status, payment_status, razorpay_order_id, payment_expires_at)
      VALUES ('on-time', 'user', 80, 'pending-payment', 'pending', 'g1', NOW() + INTERVAL '1 minute'),
             ('late', 'user', 80, 'pending-payment', 'pending', 'g2', NOW() - INTERVAL '1 second'),
             ('expired', 'user', 80, 'pending-payment', 'pending', 'g3', NOW() - INTERVAL '1 second'),
             ('legacy', 'user', 80, 'pending-payment', 'pending', 'g4', NULL),
             ('other', 'user', 80, 'placed', 'pay_on_delivery', NULL, NULL)`);
    await pool.query(`INSERT INTO orders (id, user_uid, total, status, payment_status, razorpay_order_id, created_at)
      VALUES ('old-pending', 'user', 80, 'pending-payment', 'pending', 'old1', NOW() - INTERVAL '3 minutes'),
             ('old-capture', 'user', 80, 'pending-payment', 'pending', 'old2', NOW() - INTERVAL '3 minutes')`);

    assert.equal(await recordCapturedPayment(pool, { gatewayOrderId: "g1", paymentId: "p1", amount: 7900 }), undefined);
    assert.equal(await recordCapturedPayment(pool, { gatewayOrderId: "g1", paymentId: "p1", amount: 8000, userId: "other" }), undefined);
    const paid = await recordCapturedPayment(pool, { gatewayOrderId: "g1", paymentId: "p1", amount: 8000, userId: "user" });
    assert.equal(paid.status, "placed");
    assert.equal(paid.payment_status, "paid");
    const duplicate = await recordCapturedPayment(pool, { gatewayOrderId: "g1", paymentId: "p1", amount: 8000 });
    assert.equal(duplicate.status, "placed");
    assert.equal(await recordCapturedPayment(pool, { gatewayOrderId: "g1", paymentId: "different", amount: 8000 }), undefined);
    await pool.query(`INSERT INTO orders (id, user_uid, total, status, payment_status, razorpay_order_id, payment_expires_at)
      VALUES ('fractional', 'user', 94.62, 'pending-payment', 'pending', 'fractional-gateway', NOW() + INTERVAL '1 minute')`);
    assert.equal(await recordCapturedPayment(pool, { gatewayOrderId: "fractional-gateway", paymentId: "fractional-payment", amount: 9461 }), undefined);
    assert.equal((await recordCapturedPayment(pool, { gatewayOrderId: "fractional-gateway", paymentId: "fractional-payment", amount: 9462 })).payment_status, "paid");

    const late = await recordCapturedPayment(pool, { gatewayOrderId: "g2", paymentId: "p2", amount: 8000 });
    assert.equal(late.status, "cancelled");
    assert.equal(late.payment_status, "refund_required");
    const oldCapture = await recordCapturedPayment(pool, { gatewayOrderId: "old2", paymentId: "old-pay2", amount: 8000 });
    assert.equal(oldCapture.status, "cancelled");
    assert.equal(oldCapture.payment_status, "refund_required");
    await expirePendingPayments(pool);
    const oldPending = (await pool.query("SELECT status, payment_status, payment_expires_at IS NOT NULL AS has_deadline FROM orders WHERE id = 'old-pending'")).rows[0];
    assert.deepEqual(oldPending, { status: "cancelled", payment_status: "failed", has_deadline: true });
    assert.equal((await recordCapturedPayment(pool, { gatewayOrderId: "old1", paymentId: "old-pay1", amount: 8000 })).payment_status, "refund_required");
    const expired = (await pool.query("SELECT status, payment_status FROM orders WHERE id = 'expired'")).rows[0];
    assert.deepEqual(expired, { status: "cancelled", payment_status: "failed" });
    const refund = await recordCapturedPayment(pool, { gatewayOrderId: "g3", paymentId: "p3", amount: 8000 });
    assert.equal(refund.status, "cancelled");
    assert.equal(refund.payment_status, "refund_required");
    assert.equal((await recordCapturedPayment(pool, { gatewayOrderId: "g3", paymentId: "p3", amount: 8000 })).payment_status, "refund_required");
    assert.equal((await recordCapturedPayment(pool, { gatewayOrderId: "g4", paymentId: "p4", amount: 8000 })).status, "placed");
    assert.equal((await pool.query("SELECT status FROM orders WHERE id = 'other'")).rows[0].status, "placed");

    await pool.query(`INSERT INTO orders (id, user_uid, total, status, payment_status, razorpay_order_id, payment_expires_at)
      VALUES ('webhook', 'user', 80, 'pending-payment', 'pending', 'g5', NOW() - INTERVAL '1 second')`);
    const secret = "test-webhook-secret";
    const app = express();
    const webhook = createPaymentWebhook(pool, () => secret);
    app.post("/webhook", express.raw({ type: "application/json" }), (req, res, next) => Promise.resolve(webhook(req, res)).catch(next));
    server = await new Promise((resolve) => { const instance = app.listen(0, "127.0.0.1", () => resolve(instance)); });
    const event = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "p5", order_id: "g5", amount: 8000, currency: "INR" } } } });
    const signature = createHmac("sha256", secret).update(event).digest("hex");
    const send = (signatureValue, body = event) => fetch(`http://127.0.0.1:${server.address().port}/webhook`, {
      method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": signatureValue }, body,
    });
    assert.equal((await send("invalid")).status, 400);
    assert.equal((await pool.query("SELECT status FROM orders WHERE id = 'webhook'")).rows[0].status, "pending-payment");
    assert.equal((await send(signature)).status, 200);
    assert.equal((await send(signature)).status, 200);
    assert.deepEqual((await pool.query("SELECT status, payment_status, razorpay_payment_id FROM orders WHERE id = 'webhook'")).rows[0],
      { status: "cancelled", payment_status: "refund_required", razorpay_payment_id: "p5" });

    await pool.query(`INSERT INTO orders (id, user_uid, total, status, payment_status, razorpay_order_id, payment_expires_at)
      VALUES ('race-late', 'user', 80, 'pending-payment', 'pending', 'g6', NOW() - INTERVAL '1 second'),
             ('race-on-time', 'user', 80, 'pending-payment', 'pending', 'g7', NOW() + INTERVAL '1 minute')`);
    await Promise.all([
      expirePendingPayments(pool),
      recordCapturedPayment(pool, { gatewayOrderId: "g6", paymentId: "p6", amount: 8000 }),
      recordCapturedPayment(pool, { gatewayOrderId: "g7", paymentId: "p7", amount: 8000 }),
    ]);
    assert.deepEqual((await pool.query("SELECT id, status, payment_status FROM orders WHERE id LIKE 'race-%' ORDER BY id")).rows, [
      { id: "race-late", status: "cancelled", payment_status: "refund_required" },
      { id: "race-on-time", status: "placed", payment_status: "paid" },
    ]);

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`INSERT INTO orders (id, user_uid, total, status, payment_status, payment_expires_at)
        VALUES ('119-seconds', 'user', 80, 'pending-payment', 'pending', NOW() + INTERVAL '1 second'),
               ('120-seconds', 'user', 80, 'pending-payment', 'pending', NOW()),
               ('121-seconds', 'user', 80, 'pending-payment', 'pending', NOW() - INTERVAL '1 second')`);
      await expirePendingPayments(client);
      const { rows } = await client.query("SELECT id, status FROM orders WHERE id LIKE '%-seconds' ORDER BY id");
      assert.deepEqual(rows, [
        { id: "119-seconds", status: "pending-payment" },
        { id: "120-seconds", status: "cancelled" },
        { id: "121-seconds", status: "cancelled" },
      ]);
      await client.query("COMMIT");
    } finally {
      client.release();
    }
  } finally {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    if (pool) await pool.end();
    if (created) await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.end();
  }
});
