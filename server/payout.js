import { randomUUID } from "node:crypto";
import express from "express";
import { z } from "zod";

async function balanceFor(client, restaurantId) {
  const { rows } = await client.query(
    `SELECT
       COALESCE(SUM(CASE WHEN status = 'delivered' AND payment_method = 'UPI' AND payment_status = 'paid'
         THEN CASE WHEN platform_fee_paise IS NULL THEN total * 90
           ELSE total * 100 - platform_fee_paise - platform_gst_paise - (subtotal - discount) * 10 END
         ELSE 0 END), 0)::text AS online_net,
       COALESCE(SUM(CASE WHEN status = 'delivered' AND payment_method = 'Cash on delivery'
         THEN CASE WHEN platform_fee_paise IS NULL THEN total * 10
           ELSE (subtotal - discount) * 10 + platform_fee_paise + platform_gst_paise END
         ELSE 0 END), 0)::text AS cod_commission
     FROM orders WHERE restaurant_id = $1`,
    [restaurantId],
  );
  const reserved = await client.query(
    "SELECT COALESCE(SUM(amount_paise), 0)::text AS amount FROM payout_requests WHERE restaurant_id = $1 AND status IN ('pending', 'paid')",
    [restaurantId],
  );
  const onlineNetPaise = Number(rows[0].online_net);
  const codCommissionPaise = Number(rows[0].cod_commission);
  const reservedPaise = Number(reserved.rows[0].amount);
  if (![onlineNetPaise, codCommissionPaise, reservedPaise].every(Number.isSafeInteger)) {
    throw new Error("Payout balance exceeds the supported range.");
  }
  const balancePaise = onlineNetPaise - codCommissionPaise - reservedPaise;
  if (!Number.isSafeInteger(balancePaise)) throw new Error("Payout balance exceeds the supported range.");
  return { onlineNetPaise, codCommissionPaise, reservedPaise, balancePaise, availablePaise: Math.max(0, balancePaise) };
}

const requestColumns = `p.id, p.restaurant_id AS "restaurantId", p.amount_paise::text AS "amountPaise",
  p.status, p.requested_at AS "requestedAt", p.resolved_at AS "resolvedAt"`;

function mapRequest(row) {
  const amountPaise = Number(row.amountPaise);
  if (!Number.isSafeInteger(amountPaise)) throw new Error("Payout amount exceeds the supported range.");
  return { ...row, amountPaise };
}

export function createPayoutRouter({ pool, authenticate, endpoint, isAdmin }) {
  const router = express.Router();
  const authorized = (handler) => [authenticate, endpoint(handler)];

  router.get("/staff/restaurants/:restaurantId/payouts", ...authorized(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT r.id FROM restaurants r JOIN staff_assignments s ON s.restaurant_id = r.id
       WHERE r.id = $1 AND r.active = TRUE AND s.firebase_uid = $2`,
      [req.params.restaurantId, req.identity.uid],
    );
    if (!rows.length) return res.status(404).json({ error: "Restaurant not found." });
    const balance = await balanceFor(pool, req.params.restaurantId);
    const requests = await pool.query(
      `SELECT ${requestColumns} FROM payout_requests p WHERE p.restaurant_id = $1 ORDER BY p.requested_at DESC, p.id DESC`,
      [req.params.restaurantId],
    );
    res.set("Cache-Control", "no-store").json({ balance, requests: requests.rows.map(mapRequest) });
  }));

  router.post("/staff/restaurants/:restaurantId/payouts", ...authorized(async (req, res) => {
    const parsed = z.object({ amountPaise: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Enter a valid payout amount in paise." });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query(
        `SELECT r.id FROM restaurants r JOIN staff_assignments s ON s.restaurant_id = r.id
         WHERE r.id = $1 AND r.active = TRUE AND s.firebase_uid = $2 FOR UPDATE OF r`,
        [req.params.restaurantId, req.identity.uid],
      );
      if (!rows.length) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Restaurant not found." });
      }
      const pending = await client.query("SELECT id FROM payout_requests WHERE restaurant_id = $1 AND status = 'pending'", [req.params.restaurantId]);
      if (pending.rowCount) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "A payout request is already awaiting review." });
      }
      const balance = await balanceFor(client, req.params.restaurantId);
      if (parsed.data.amountPaise > balance.availablePaise) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "The requested amount exceeds the available payout balance." });
      }
      const result = await client.query(
        `INSERT INTO payout_requests (id, restaurant_id, requested_by, amount_paise)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [randomUUID(), req.params.restaurantId, req.identity.uid, parsed.data.amountPaise],
      );
      await client.query("COMMIT");
      res.status(201).json({ id: result.rows[0].id });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }));

  router.get("/admin/payouts", ...authorized(async (req, res) => {
    if (!isAdmin(req.identity.uid)) return res.status(403).json({ error: "Platform administrator access is required." });
    const { rows } = await pool.query(
      `SELECT ${requestColumns}, r.name AS "restaurantName" FROM payout_requests p
       JOIN restaurants r ON r.id = p.restaurant_id ORDER BY p.requested_at DESC, p.id DESC`,
    );
    const balances = new Map();
    for (const row of rows) {
      if (!balances.has(row.restaurantId)) balances.set(row.restaurantId, await balanceFor(pool, row.restaurantId));
    }
    res.set("Cache-Control", "no-store").json(rows.map((row) => ({ ...mapRequest(row), balance: balances.get(row.restaurantId) })));
  }));

  router.patch("/admin/payouts/:payoutId", ...authorized(async (req, res) => {
    if (!isAdmin(req.identity.uid)) return res.status(403).json({ error: "Platform administrator access is required." });
    const parsed = z.object({ status: z.enum(["paid", "rejected"]) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid payout decision." });
    const { rows } = await pool.query(
      `UPDATE payout_requests SET status = $2, resolved_by = $3, resolved_at = NOW()
       WHERE id = $1 AND status = 'pending' RETURNING id`,
      [req.params.payoutId, parsed.data.status, req.identity.uid],
    );
    if (!rows.length) return res.status(409).json({ error: "Payout request is no longer pending or does not exist." });
    res.json({ id: rows[0].id, status: parsed.data.status });
  }));
  return router;
}
