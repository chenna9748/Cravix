import { Router } from "express";
import { z } from "zod";

function offerDetail(code, { discountType, amount, minimum, cap }) {
  return [
    discountType === "percent" ? `${amount}% off` : `₹${amount} off`,
    ...(cap !== null ? [`up to ₹${cap}`] : []),
    ...(minimum > 0 ? [`minimum order ₹${minimum}`] : []),
    ...(code === "FIRSTBITE" ? ["first order only"] : []),
  ].join(" · ");
}

export function createOfferRouter({ pool, authenticate, endpoint, isAdmin }) {
  const router = Router();
  router.post("/admin/offers", authenticate, endpoint(async (req, res) => {
    if (!isAdmin(req.identity.uid)) return res.status(403).json({ error: "Platform administrator access is required." });
    const schema = z.object({
      code: z.string().regex(/^[A-Z0-9]{4,16}$/), title: z.string().trim().min(1).max(80),
      amount: z.number().int().min(1).max(9999), minimum: z.number().int().min(0).default(199),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Offer details are invalid." });
    const offer = { ...parsed.data, kind: "admin", discountType: "fixed", cap: null };
    offer.detail = offerDetail(offer.code, offer);
    const { rows } = await pool.query(
      `INSERT INTO offers (code, title, detail, kind, amount, discount_type, minimum)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (code) DO UPDATE SET title = EXCLUDED.title, detail = EXCLUDED.detail, kind = EXCLUDED.kind,
         amount = EXCLUDED.amount, discount_type = EXCLUDED.discount_type, minimum = EXCLUDED.minimum, cap = NULL, active = TRUE
       WHERE offers.active = FALSE RETURNING code`,
      [offer.code, offer.title, offer.detail, offer.kind, offer.amount, offer.discountType, offer.minimum],
    );
    if (!rows[0]) return res.status(409).json({ error: "That coupon code already exists." });
    return res.status(201).json(offer);
  }));

  router.patch("/admin/offers/:code", authenticate, endpoint(async (req, res) => {
    if (!isAdmin(req.identity.uid)) return res.status(403).json({ error: "Platform administrator access is required." });
    const schema = z.object({
      title: z.string().trim().min(1).max(80),
      discountType: z.enum(["fixed", "percent"]),
      amount: z.number().int().min(1).max(9999),
      minimum: z.number().int().min(0).max(999999),
      cap: z.number().int().min(1).max(999999).nullable(),
    }).strict().refine((offer) => offer.discountType !== "percent" || offer.amount <= 100)
      .refine((offer) => offer.discountType === "percent" || offer.cap === null);
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Offer details are invalid." });
    const { title, discountType, amount, minimum, cap } = parsed.data;
    const detail = offerDetail(req.params.code, parsed.data);
    const { rows } = await pool.query(
      `UPDATE offers SET title = $2, detail = $3, discount_type = $4, amount = $5, minimum = $6, cap = $7
       WHERE code = $1 AND active = TRUE RETURNING code`,
      [req.params.code, title, detail, discountType, amount, minimum, cap],
    );
    if (!rows[0]) return res.status(404).json({ error: "Offer not found." });
    return res.json({ ok: true });
  }));

  router.delete("/admin/offers/:code", authenticate, endpoint(async (req, res) => {
    if (!isAdmin(req.identity.uid)) return res.status(403).json({ error: "Platform administrator access is required." });
    const { rowCount } = await pool.query("UPDATE offers SET active = FALSE WHERE code = $1 AND active = TRUE", [req.params.code]);
    if (!rowCount) return res.status(404).json({ error: "Offer not found." });
    return res.status(204).end();
  }));
  return router;
}
