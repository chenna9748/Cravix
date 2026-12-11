import { randomUUID } from "node:crypto";
import express from "express";
import { z } from "zod";
import { toClientMenuItem } from "./domain.js";

const menuSchema = z.object({
  name: z.string().trim().min(1).max(70),
  description: z.string().trim().max(300),
  price: z.number().int().min(1).max(9999),
  category: z.string().trim().min(1).max(40),
  veg: z.boolean(),
  preparationMinutes: z.number().int().min(1).max(600).nullable(),
});

const time = z.union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)]);
const profileSchema = z.object({
  name: z.string().trim().min(2).max(70),
  phone: z.string().trim().max(30).regex(/^[+\d\s()-]*$/),
  email: z.union([z.literal(""), z.string().trim().email().max(100)]),
  address: z.string().trim().max(300),
  location: z.string().trim().max(150),
  description: z.string().trim().max(500),
  openingTime: time,
  closingTime: time,
  operatingDays: z.array(z.enum(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"])).max(7),
  cuisines: z.array(z.string().trim().min(1).max(40)).min(1).max(5),
  shopNumber: z.string().trim().min(1).max(100),
  fssaiNumber: z.string().trim().regex(/^\d{14}$/),
  panNumber: z.string().trim().toUpperCase().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/),
  bankAccountHolder: z.string().trim().min(2).max(100),
  bankAccountNumber: z.string().trim().regex(/^\d{9,18}$/),
  bankIfsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/),
});

function imageType(bytes) {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export function createOwnerRouter({ pool, authenticate, endpoint, loadOrders }) {
  const router = express.Router();
  const authorized = (handler) => [authenticate, endpoint(handler)];

  router.patch("/staff/orders/:orderId/status", ...authorized(async (req, res) => {
    const parsed = z.object({ status: z.enum(["placed", "accepted", "preparing", "ready", "out-for-delivery", "delivered", "rejected", "cancelled"]) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid order status." });
    const { rows: assignments } = await pool.query(
      `SELECT s.restaurant_id FROM staff_assignments s JOIN restaurants r ON r.id = s.restaurant_id
       WHERE s.firebase_uid = $1 AND r.active = TRUE`, [req.identity.uid],
    );
    const restaurantIds = assignments.map((entry) => entry.restaurant_id);
    if (!restaurantIds.length) return res.status(403).json({ error: "Restaurant staff access is required." });
    const transitions = {
      placed: ["accepted", "rejected"], accepted: ["preparing", "ready"], preparing: ["ready"],
      ready: ["out-for-delivery", "delivered"], "out-for-delivery": ["delivered"],
    };
    const { rows } = await pool.query("SELECT status, restaurant_id FROM orders WHERE id = $1", [req.params.orderId]);
    const current = rows[0];
    if (!current || !restaurantIds.includes(current.restaurant_id)) return res.status(404).json({ error: "Order not found for your restaurant." });
    if (!transitions[current.status]?.includes(parsed.data.status)) return res.status(409).json({ error: "That order status transition is not allowed." });
    const updated = await pool.query(
      `WITH changed AS (
         UPDATE orders SET status = CASE WHEN $2 = 'accepted' THEN 'preparing' ELSE $2 END,
         payment_status = CASE WHEN $2 = 'rejected' AND payment_status = 'paid' AND total > 0 THEN 'refund_required' ELSE payment_status END,
         updated_at = NOW()
         WHERE id = $1 AND status = $3 AND restaurant_id = ANY($4::text[]) AND EXISTS
           (SELECT 1 FROM staff_assignments s JOIN restaurants r ON r.id=s.restaurant_id
            WHERE s.firebase_uid=$5 AND s.restaurant_id=orders.restaurant_id AND r.active=TRUE) RETURNING id
       ), decision AS (
         INSERT INTO order_decisions (order_id, decision)
         SELECT id, $2 FROM changed WHERE $2 IN ('accepted', 'rejected')
       )
       SELECT id FROM changed`,
      [req.params.orderId, parsed.data.status, current.status, restaurantIds, req.identity.uid],
    );
    if (!updated.rowCount) return res.status(409).json({ error: "The order changed. Refresh and try again." });
    const order = await loadOrders("WHERE o.id = $1", [req.params.orderId]);
    res.json(order[0]);
  }));

  router.patch("/staff/orders/:orderId/settle-cod", ...authorized(async (req, res) => {
    const { rows: assignments } = await pool.query(
      `SELECT s.restaurant_id FROM staff_assignments s JOIN restaurants r ON r.id = s.restaurant_id
       WHERE s.firebase_uid = $1 AND r.active = TRUE`, [req.identity.uid],
    );
    const restaurantIds = assignments.map((entry) => entry.restaurant_id);
    if (!restaurantIds.length) return res.status(403).json({ error: "Restaurant staff access is required." });
    
    const { rows } = await pool.query(
      "SELECT payment_method, restaurant_id, cod_settled FROM orders WHERE id = $1",
      [req.params.orderId],
    );
    const order = rows[0];
    if (!order || !restaurantIds.includes(order.restaurant_id)) {
      return res.status(404).json({ error: "Order not found for your restaurant." });
    }
    if (order.payment_method !== "Cash on delivery") {
      return res.status(409).json({ error: "This order is not a cash on delivery order." });
    }
    if (order.cod_settled) {
      return res.status(409).json({ error: "This order's payment has already been settled." });
    }

    const updated = await pool.query(
      `UPDATE orders SET cod_settled = TRUE, cod_settled_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND restaurant_id = ANY($2::text[]) AND payment_method = 'Cash on delivery' AND cod_settled = FALSE
       RETURNING *`,
      [req.params.orderId, restaurantIds],
    );
    
    if (!updated.rowCount) {
      return res.status(409).json({ error: "The order changed. Refresh and try again." });
    }
    
    const updatedOrder = await loadOrders("WHERE o.id = $1", [req.params.orderId]);
    res.json(updatedOrder[0]);
  }));

  router.get("/order-decisions", ...authorized(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT d.order_id AS "orderId", d.decision, o.restaurant_name AS "restaurantName",
       o.payment_status AS "paymentStatus"
       FROM order_decisions d JOIN orders o ON o.id=d.order_id
       WHERE o.user_uid=$1 AND d.read_at IS NULL ORDER BY d.created_at, d.order_id`,
      [req.identity.uid],
    );
    res.set("Cache-Control", "no-store").json(rows);
  }));

  router.patch("/order-decisions/:orderId/read", ...authorized(async (req, res) => {
    const { rowCount } = await pool.query(
      `UPDATE order_decisions d SET read_at=COALESCE(d.read_at, NOW())
       FROM orders o WHERE d.order_id=o.id AND o.user_uid=$1 AND d.order_id=$2`,
      [req.identity.uid, req.params.orderId],
    );
    if (!rowCount) return res.status(404).json({ error: "Order notification not found." });
    res.status(204).end();
  }));

  router.get("/images/:imageId", endpoint(async (req, res) => {
    const { rows } = await pool.query("SELECT content_type, content FROM restaurant_images WHERE id = $1", [req.params.imageId]);
    if (!rows[0]) return res.status(404).json({ error: "Image not found." });
    res.set("Content-Type", rows[0].content_type).set("X-Content-Type-Options", "nosniff");
    res.send(rows[0].content);
  }));

  router.put("/staff/restaurants/:restaurantId/profile", ...authorized(async (req, res) => {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Check the restaurant details and try again.", details: parsed.error.flatten() });
    const p = parsed.data;
    const { rowCount } = await pool.query(
      `UPDATE restaurants r SET name=$3, phone=$4, email=$5, address=$6, location=$7, description=$8,
       opening_time=$9, closing_time=$10, operating_days=$11, cuisines=$12,
       shop_number=$13, fssai_number=$14, pan_number=$15, bank_account_holder=$16,
       bank_account_number=$17, bank_ifsc=$18
       WHERE r.id=$1 AND r.active=TRUE AND EXISTS
       (SELECT 1 FROM staff_assignments s WHERE s.firebase_uid=$2 AND s.restaurant_id=r.id)`,
      [req.params.restaurantId, req.identity.uid, p.name, p.phone, p.email, p.address, p.location, p.description,
        p.openingTime, p.closingTime, p.operatingDays, p.cuisines,
        p.shopNumber, p.fssaiNumber, p.panNumber, p.bankAccountHolder, p.bankAccountNumber, p.bankIfsc],
    );
    if (!rowCount) return res.status(404).json({ error: "Restaurant not found for your account." });
    res.json({ ok: true });
  }));

  router.post("/staff/restaurants/:restaurantId/fssai", authenticate,
    express.raw({ type: "application/pdf", limit: "5mb" }),
    endpoint(async (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length < 5 || req.body.subarray(0, 4).toString("ascii") !== "%PDF") {
        return res.status(400).json({ error: "Upload a valid PDF file." });
      }
      const { rowCount } = await pool.query(
        `UPDATE restaurants r SET id=r.id WHERE r.id=$1 AND r.active=TRUE AND EXISTS
         (SELECT 1 FROM staff_assignments s WHERE s.firebase_uid=$2 AND s.restaurant_id=r.id)`,
        [req.params.restaurantId, req.identity.uid],
      );
      if (!rowCount) return res.status(404).json({ error: "Restaurant not found for your account." });
      const documentId = randomUUID();
      await pool.query(
        `INSERT INTO restaurant_documents (id, restaurant_id, kind, name, content_type, content)
         VALUES ($1,$2,'fssai','FSSAI.pdf','application/pdf',$3)
         ON CONFLICT (restaurant_id, kind) DO UPDATE SET id=EXCLUDED.id, name=EXCLUDED.name,
         content_type=EXCLUDED.content_type, content=EXCLUDED.content, created_at=NOW()`,
        [documentId, req.params.restaurantId, req.body],
      );
      res.json({ uploaded: true, documentName: "FSSAI.pdf" });
    }));

  router.get("/staff/restaurants/:restaurantId/fssai", authenticate, endpoint(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT d.name, d.content_type, d.content FROM restaurant_documents d
       JOIN restaurants r ON r.id=d.restaurant_id
       WHERE d.restaurant_id=$1 AND d.kind='fssai' AND r.active=TRUE AND EXISTS
       (SELECT 1 FROM staff_assignments s WHERE s.firebase_uid=$2 AND s.restaurant_id=d.restaurant_id)`,
      [req.params.restaurantId, req.identity.uid],
    );
    if (!rows[0]) return res.status(404).json({ error: "FSSAI document not found." });
    res.set("Content-Type", rows[0].content_type)
      .set("Content-Disposition", `inline; filename="${rows[0].name}"`)
      .set("X-Content-Type-Options", "nosniff")
      .send(rows[0].content);
  }));

  router.post("/staff/restaurants/:restaurantId/menu", ...authorized(async (req, res) => {
    const parsed = menuSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Check the menu item details and try again.", details: parsed.error.flatten() });
    const m = parsed.data;
    const { rows } = await pool.query(
      `INSERT INTO menu_items (id, restaurant_id, name, description, price, category, veg, preparation_minutes, image)
       SELECT $3, r.id, $4, $5, $6, $7, $8, $9, '/food-photos/hostelbites-hero.jpg' FROM restaurants r
       WHERE r.id=$1 AND r.active=TRUE AND EXISTS
       (SELECT 1 FROM staff_assignments s WHERE s.firebase_uid=$2 AND s.restaurant_id=r.id) RETURNING *`,
      [req.params.restaurantId, req.identity.uid, randomUUID(), m.name, m.description, m.price, m.category, m.veg, m.preparationMinutes],
    );
    if (!rows[0]) return res.status(404).json({ error: "Restaurant not found for your account." });
    res.status(201).json(toClientMenuItem(rows[0]));
  }));

  router.put("/staff/menu/:itemId", ...authorized(async (req, res) => {
    const parsed = menuSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Check the menu item details and try again.", details: parsed.error.flatten() });
    const m = parsed.data;
    const { rows } = await pool.query(
      `UPDATE menu_items m SET name=$3, description=$4, price=$5, category=$6, veg=$7, preparation_minutes=$8
       WHERE m.id=$1 AND m.deleted=FALSE AND EXISTS
       (SELECT 1 FROM staff_assignments s JOIN restaurants r ON r.id=s.restaurant_id
        WHERE s.firebase_uid=$2 AND s.restaurant_id=m.restaurant_id AND r.active=TRUE) RETURNING m.*`,
      [req.params.itemId, req.identity.uid, m.name, m.description, m.price, m.category, m.veg, m.preparationMinutes],
    );
    if (!rows[0]) return res.status(404).json({ error: "Menu item not found for your account." });
    res.json(toClientMenuItem(rows[0]));
  }));

  router.delete("/staff/menu/:itemId", ...authorized(async (req, res) => {
    const { rowCount } = await pool.query(
      `UPDATE menu_items m SET deleted=TRUE, available=FALSE WHERE m.id=$1 AND m.deleted=FALSE AND EXISTS
       (SELECT 1 FROM staff_assignments s JOIN restaurants r ON r.id=s.restaurant_id
        WHERE s.firebase_uid=$2 AND s.restaurant_id=m.restaurant_id AND r.active=TRUE)`,
      [req.params.itemId, req.identity.uid],
    );
    if (!rowCount) return res.status(404).json({ error: "Menu item not found for your account." });
    res.status(204).end();
  }));

  router.post("/staff/:kind/:id/image", authenticate,
    express.raw({ type: ["image/png", "image/jpeg", "image/webp"], limit: "2mb" }),
    endpoint(async (req, res) => {
      if (!["restaurants", "menu"].includes(req.params.kind)) return res.status(404).json({ error: "Image target not found." });
      if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: "Choose a PNG, JPEG or WebP image." });
      const contentType = imageType(req.body);
      if (!contentType || contentType !== req.get("content-type")) return res.status(400).json({ error: "Image content does not match its format." });
      const isMenu = req.params.kind === "menu";
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const target = await client.query(isMenu
          ? `SELECT m.restaurant_id AS id FROM menu_items m JOIN restaurants r ON r.id=m.restaurant_id
             WHERE m.id=$1 AND m.deleted=FALSE AND r.active=TRUE AND EXISTS
             (SELECT 1 FROM staff_assignments s WHERE s.firebase_uid=$2 AND s.restaurant_id=m.restaurant_id) FOR UPDATE OF m`
          : `SELECT r.id FROM restaurants r WHERE r.id=$1 AND r.active=TRUE AND EXISTS
             (SELECT 1 FROM staff_assignments s WHERE s.firebase_uid=$2 AND s.restaurant_id=r.id) FOR UPDATE OF r`,
        [req.params.id, req.identity.uid]);
        if (!target.rows[0]) {
          await client.query("ROLLBACK");
          return res.status(404).json({ error: "Image target not found for your account." });
        }
        const imageId = randomUUID();
        await client.query("INSERT INTO restaurant_images (id, restaurant_id, content_type, content) VALUES ($1,$2,$3,$4)",
          [imageId, target.rows[0].id, contentType, req.body]);
        const image = `/api/images/${imageId}`;
        await client.query(isMenu ? "UPDATE menu_items SET image=$2 WHERE id=$1" : "UPDATE restaurants SET image=$2 WHERE id=$1", [req.params.id, image]);
        await client.query("COMMIT");
        res.json({ image });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }));

  return router;
}
