import { randomUUID } from "node:crypto";
import express from "express";
import { z } from "zod";
import { campusOptions } from "../src/data/campuses.js";

const registrationSchema = z.object({
  ownerName: z.string().trim().min(2).max(60),
  email: z.string().trim().email().max(100),
  restaurantName: z.string().trim().min(2).max(70),
  campus: z.enum(campusOptions),
});

export function createRegistrationRouter({ pool, authenticate, endpoint, mapProfile }) {
  const router = express.Router();
  router.post("/restaurants/register", authenticate, endpoint(async (req, res) => {
    const parsed = registrationSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Check the restaurant registration details and try again.", details: parsed.error.flatten() });
    const phoneMatch = /^\+91([6-9]\d{9})$/.exec(req.identity.phone_number || "");
    if (!phoneMatch) return res.status(400).json({ error: "A verified Indian phone number is required." });
    const phone = phoneMatch[1];
    const { ownerName, email, restaurantName, campus } = parsed.data;
    const client = await pool.connect();
    let committed = false;
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [req.identity.uid]);
      const existing = await client.query("SELECT 1 FROM staff_assignments WHERE firebase_uid = $1", [req.identity.uid]);
      if (existing.rowCount) return res.status(409).json({ error: "This account already has restaurant access. Sign in to your dashboard." });
      const { rows } = await client.query(
        `INSERT INTO users (firebase_uid, phone, name, email, college, hostel_type, block, room)
         VALUES ($1, $2, $3, $4, $5, 'Other student housing', '', '')
         ON CONFLICT (firebase_uid) DO UPDATE SET firebase_uid = EXCLUDED.firebase_uid RETURNING *`,
        [req.identity.uid, phone, ownerName, email, campus],
      );
      const id = `restaurant-${randomUUID()}`;
      await client.query(
        `INSERT INTO restaurants (id, name, campus, phone, email, open, image)
         VALUES ($1, $2, $3, $4, $5, FALSE, '/food-photos/hostelbites-hero.jpg')`,
        [id, restaurantName, campus, phone, email],
      );
      await client.query("INSERT INTO staff_assignments (firebase_uid, restaurant_id) VALUES ($1, $2)", [req.identity.uid, id]);
      await client.query("COMMIT");
      committed = true;
      res.status(201).json({ profile: mapProfile(rows[0]), restaurantId: id });
    } finally {
      try { if (!committed) await client.query("ROLLBACK"); } finally { client.release(); }
    }
  }));
  return router;
}
