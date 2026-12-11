import { createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import Razorpay from "razorpay";
import { z } from "zod";
import { seedCatalog } from "./data.js";
import { assertCashOnDelivery, assertCouponTerms, assertRestaurantCampus, calculateDiscount, createOrderId, priceCart, toClientMenuItem, toClientOrderStatus } from "./domain.js";
import { firebaseAuthenticationError, verifyFirebaseToken } from "./firebase.js";
import { createOwnerRouter } from "./owner.js";
import { createPayoutRouter } from "./payout.js";
import { campusOptions } from "../src/data/campuses.js";
import { createRegistrationRouter } from "./registration.js";
import { createPaymentWebhook, expirePendingPayments, recordCapturedPayment } from "./payment.js";
import { createOfferRouter } from "./offers.js";
import { calculateOrderCharges } from "../src/utils/pricing.js";
import { createDatabasePool } from "./database.js";
import { sendOTP, validateOTP, createCustomToken, getOTPForDebug } from "./firebase-auth.js";

dotenv.config({ path: ".env.local" });
dotenv.config();

const app = express();
const port = Number(process.env.API_PORT || 3001);
const pool = createDatabasePool(process.env.DATABASE_URL);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const razorpay = process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
  ? new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET })
  : null;

const apiLimiter = rateLimit({ windowMs: 60_000, limit: 180, standardHeaders: "draft-7", legacyHeaders: false });
const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://127.0.0.1:5173,http://localhost:5173")
  .split(",").map((origin) => origin.trim()).filter(Boolean);

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(apiLimiter);

// Serve static frontend files
app.use(express.static(path.join(__dirname, "../dist")));

// Request logging middleware
app.use((req, res, next) => {
  if (req.path.includes('/auth/')) {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  }
  next();
});

const endpoint = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

function requireRazorpay() {
  if (!razorpay) {
    const error = new Error("Razorpay is not configured. Add the test API keys to the backend environment.");
    error.status = 503;
    throw error;
  }
  return razorpay;
}

async function authenticate(req, res, next) {
  const authorization = req.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return res.status(401).json({ error: "Sign in with a verified phone number to continue." });
  try {
    req.identity = await verifyFirebaseToken(token);
    next();
  } catch (error) {
    next(firebaseAuthenticationError(error));
  }
}

function isAdmin(uid) {
  return (process.env.ADMIN_UIDS || "").split(",").map((value) => value.trim()).includes(uid);
}

function asyncRoute(handler) {
  return [authenticate, endpoint(handler)];
}

function mapRestaurant(row, menu, includeSensitive = false) {
  const restaurant = {
    id: row.id, name: row.name, tagline: row.tagline, cuisines: row.cuisines, rating: Number(row.rating),
    reviews: row.reviews, time: row.time, minOrder: row.min_order, open: row.open, featured: row.featured,
    offer: row.offer, image: row.image, phone: row.phone, menuReference: row.menu_reference, menu,
    campus: row.campus, email: row.email, address: row.address, location: row.location, description: row.description,
    openingTime: row.opening_time, closingTime: row.closing_time, operatingDays: row.operating_days,
  };
  if (includeSensitive) {
    Object.assign(restaurant, {
      shopNumber: row.shop_number || "",
      fssaiNumber: row.fssai_number || "",
      panNumber: row.pan_number || "",
      bankAccountHolder: row.bank_account_holder || "",
      bankAccountNumber: row.bank_account_number || "",
      bankIfsc: row.bank_ifsc || "",
      fssaiDocumentName: row.fssai_document_name || "",
    });
  }
  return restaurant;
}

async function loadRestaurants(
  query = "SELECT * FROM restaurants WHERE active = TRUE ORDER BY created_at, name",
  values = [],
  includeSensitive = false,
) {
  const { rows } = await pool.query(query, values);
  const result = [];
  for (const row of rows) {
    const menuResult = await pool.query("SELECT * FROM menu_items WHERE restaurant_id = $1 AND deleted = FALSE ORDER BY name", [row.id]);
    if (includeSensitive) {
      const documentResult = await pool.query(
        "SELECT name FROM restaurant_documents WHERE restaurant_id=$1 AND kind='fssai'",
        [row.id],
      );
      row.fssai_document_name = documentResult.rows[0]?.name || "";
    }
    result.push(mapRestaurant(row, menuResult.rows.map(toClientMenuItem), includeSensitive));
  }
  return result;
}

function mapOrder(row) {
  return {
    id: row.id, studentId: row.user_uid, profile: row.profile, restaurantId: row.restaurant_id,
    restaurantName: row.restaurant_name, items: row.items, instructions: row.instructions, subtotal: row.subtotal,
    discount: row.discount, couponCode: row.coupon_code, deliveryFee: row.delivery_fee, total: Number(row.total),
    foodGstPaise: row.food_gst_paise, platformFeePaise: row.platform_fee_paise, platformGstPaise: row.platform_gst_paise,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status === "pay_on_delivery" ? "Pay on delivery" : row.payment_status,
    status: toClientOrderStatus(row.status), createdAt: new Date(row.created_at).toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
    razorpayPaymentId: row.razorpay_payment_id || undefined,
    estimatedMinutes: Number.parseInt(row.estimated_minutes || "20", 10) + 10,
    codSettled: row.cod_settled || false,
    codSettledAt: row.cod_settled_at ? new Date(row.cod_settled_at).toISOString() : undefined,
  };
}

async function loadOrders(where, values) {
  await expirePendingPayments(pool);
  const { rows } = await pool.query(
    `SELECT o.*, r.time AS estimated_minutes FROM orders o JOIN restaurants r ON r.id = o.restaurant_id ${where} ORDER BY o.created_at DESC`,
    values,
  );
  return rows.map(mapOrder);
}

async function getProfile(uid) {
  const { rows } = await pool.query("SELECT * FROM users WHERE firebase_uid = $1", [uid]);
  return rows[0] || null;
}

function mapProfile(row) {
  if (!row) return null;
  return {
    id: row.firebase_uid, name: row.name, phone: row.phone, email: row.email, college: row.college,
    hostelType: row.hostel_type, block: row.block, room: row.room,
  };
}

const profileSchema = z.object({
  name: z.string().trim().min(2).max(60),
  phone: z.string().regex(/^[6-9]\d{9}$/),
  email: z.string().trim().email().max(100),
  college: z.enum(campusOptions),
  hostelType: z.enum(["Boys hostel", "Girls hostel", "Other student housing"]),
  block: z.string().trim().min(1).max(30),
  room: z.string().trim().min(1).max(20),
});

app.post("/api/payments/razorpay/webhook", express.raw({ type: "application/json", limit: "64kb" }), endpoint(createPaymentWebhook(pool, () => process.env.RAZORPAY_WEBHOOK_SECRET)));

app.use(express.json({ limit: "64kb" }));

app.get("/", (_req, res) => {
  res.json({ status: "Cravixe API running", uptime: process.uptime() });
});

app.get("/api/health", endpoint(async (_req, res) => {
  await pool.query("SELECT 1");
  res.json({ ok: true });
}));

app.get("/api/status", endpoint(async (_req, res) => {
  const { rows } = await pool.query("SELECT COUNT(*) as count FROM orders WHERE status = $1", ["delivered"]);
  res.json({ 
    status: "healthy",
    deliveredOrders: rows[0].count,
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
}));

app.get("/api/restaurants", endpoint(async (_req, res) => {
  res.json(await loadRestaurants());
}));

app.get("/api/offers", endpoint(async (_req, res) => {
  const { rows } = await pool.query("SELECT * FROM offers WHERE active = TRUE ORDER BY code");
  res.json(rows.map((offer) => ({
    code: offer.code, title: offer.title, detail: offer.detail, kind: offer.kind, amount: offer.amount,
    discountType: offer.discount_type, cap: offer.cap, minimum: offer.minimum,
  })));
}));

// Firebase OTP Routes (unauthenticated endpoints)
app.post("/api/auth/send-otp", endpoint(async (req, res) => {
  const { phone } = req.body;
  
  if (!phone || !/^\d{10}$/.test(phone.replace(/\D/g, ""))) {
    return res.status(400).json({ error: "Invalid phone number. Must be 10 digits." });
  }

  try {
    const formattedPhone = `+91${phone}`;
    const result = await sendOTP(formattedPhone);
    res.json({ success: true, message: "OTP sent successfully", otp: result.otp });
  } catch (error) {
    console.error("[send-otp] Error:", error.message);
    res.status(500).json({ error: error.message || "Failed to send OTP" });
  }
}));

app.post("/api/auth/verify-otp", endpoint(async (req, res) => {
  const { phone, otp } = req.body;
  
  console.log(`[verify-otp] Received request: phone=${phone}, otp=${otp}`);
  
  if (!phone || !/^\d{10}$/.test(phone.replace(/\D/g, ""))) {
    return res.status(400).json({ error: "Invalid phone number." });
  }

  if (!otp || !/^\d{6}$/.test(otp)) {
    return res.status(400).json({ error: "Invalid OTP. Must be 6 digits." });
  }

  try {
    const formattedPhone = `+91${phone}`;
    console.log(`[verify-otp] Formatted phone: ${formattedPhone}, OTP: ${otp}`);
    await validateOTP(formattedPhone, otp);
    
    // Create custom token for Firebase authentication
    const { token } = await createCustomToken(formattedPhone);
    
    res.json({ success: true, message: "OTP verified successfully", customToken: token });
  } catch (error) {
    console.error("OTP verification failed:", error.message);
    res.status(400).json({ error: error.message || "OTP verification failed" });
  }
}));

app.get("/api/auth/debug/otp/:phone", (req, res) => {
  const { phone } = req.params;
  
  if (!phone || !/^\d{10}$/.test(phone.replace(/\D/g, ""))) {
    return res.status(400).json({ error: "Invalid phone number. Must be 10 digits." });
  }

  const formattedPhone = `+91${phone}`;
  const otp = getOTPForDebug(formattedPhone);
  
  if (!otp) {
    return res.status(404).json({ error: "No active OTP found for this phone number. Send an OTP first." });
  }

  res.json({ success: true, phone: formattedPhone, otp, message: "DEBUG: Use this OTP to test login" });
});

app.get("/api/access", ...asyncRoute(async (req, res) => {
  const { rows } = await pool.query(
    "SELECT s.restaurant_id FROM staff_assignments s JOIN restaurants r ON r.id = s.restaurant_id WHERE s.firebase_uid = $1 AND r.active = TRUE",
    [req.identity.uid],
  );
  res.json({ owner: rows.length > 0, admin: isAdmin(req.identity.uid) });
}));

app.use("/api", createOwnerRouter({ pool, authenticate, endpoint, loadOrders }));
app.use("/api", createPayoutRouter({ pool, authenticate, endpoint, isAdmin }));
app.use("/api", createRegistrationRouter({ pool, authenticate, endpoint, mapProfile }));

app.get("/api/profile", ...asyncRoute(async (req, res) => {
  const profile = mapProfile(await getProfile(req.identity.uid));
  if (!profile) return res.status(404).json({ error: "No student profile exists for this verified phone number." });
  res.json(profile);
}));

app.put("/api/profile", ...asyncRoute(async (req, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Check the profile details and try again.", details: parsed.error.flatten() });
  const verifiedPhone = String(req.identity.phone_number || "").replace(/\D/g, "").slice(-10);
  if (!verifiedPhone || parsed.data.phone !== verifiedPhone) return res.status(400).json({ error: "The profile mobile number must match the verified Firebase phone number." });
  const profile = parsed.data;
  const { rows } = await pool.query(
    `INSERT INTO users (firebase_uid, phone, name, email, college, hostel_type, block, room)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (firebase_uid) DO UPDATE SET phone = EXCLUDED.phone, name = EXCLUDED.name, email = EXCLUDED.email,
       college = EXCLUDED.college, hostel_type = EXCLUDED.hostel_type, block = EXCLUDED.block, room = EXCLUDED.room, updated_at = NOW()
     RETURNING *`,
    [req.identity.uid, profile.phone, profile.name, profile.email, profile.college, profile.hostelType, profile.block, profile.room],
  );
  res.json(mapProfile(rows[0]));
}));

app.get("/api/orders", ...asyncRoute(async (req, res) => {
  res.json(await loadOrders("WHERE o.user_uid = $1", [req.identity.uid]));
}));

app.post("/api/orders", ...asyncRoute(async (req, res) => {
  const requestSchema = z.object({
    restaurantId: z.string().min(1).max(100),
    items: z.array(z.object({ itemId: z.string().min(1), quantity: z.number().int().min(1).max(20) })).min(1).max(40),
    instructions: z.string().max(500).optional().default(""),
    couponCode: z.string().max(16).optional().default(""),
    couponTerms: z.object({
      discountType: z.enum(["fixed", "percent"]), amount: z.number().int(),
      minimum: z.number().int(), cap: z.number().int().nullable(),
    }).optional(),
    expectedTotalPaise: z.number().int().nonnegative(),
    paymentMethod: z.enum(["Cash on delivery", "UPI"]),
  });
  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "The order details are invalid. Refresh checkout and try again.", details: parsed.error.flatten() });
  const { restaurantId, items, instructions, couponCode, couponTerms, paymentMethod, expectedTotalPaise } = parsed.data;
  assertCashOnDelivery(paymentMethod);
  const uniqueIds = [...new Set(items.map((entry) => entry.itemId))];
  if (uniqueIds.length !== items.length) return res.status(400).json({ error: "Each menu item can only appear once in the order." });
  const id = createOrderId();
  const client = await pool.connect();
  let committed = false;
  let restaurant;
  let orderRows;
  let totalPaise;
  try {
    await client.query("BEGIN");
    const { rows: profileRows } = await client.query("SELECT * FROM users WHERE firebase_uid = $1 FOR SHARE", [req.identity.uid]);
    const profile = mapProfile(profileRows[0]);
    if (!profile || !profileSchema.safeParse(profile).success) return res.status(409).json({ error: "Complete your student profile before placing an order." });
    const { rows: restaurantRows } = await client.query("SELECT * FROM restaurants WHERE id = $1 AND active = TRUE FOR SHARE", [restaurantId]);
    restaurant = restaurantRows[0];
    if (!restaurant || !restaurant.open) return res.status(409).json({ error: "This restaurant is not taking orders right now." });
    assertRestaurantCampus(restaurant, profile.college);
    const { rows: menuRows } = await client.query(
      "SELECT * FROM menu_items WHERE restaurant_id = $1 AND id = ANY($2::text[]) AND deleted = FALSE ORDER BY id FOR SHARE",
      [restaurantId, uniqueIds],
    );
    const { items: orderItems, subtotal } = priceCart(items, menuRows);
    let discount = 0;
    let appliedCoupon = "";
    if (couponCode) {
      const { rows: couponRows } = await client.query("SELECT * FROM offers WHERE code = $1 AND active = TRUE FOR SHARE", [couponCode.toUpperCase()]);
      const offer = couponRows[0];
      if (!offer) return res.status(400).json({ error: "That coupon is not valid." });
      assertCouponTerms(offer, couponTerms);
      if (offer.code === "FIRSTBITE") {
        const { rowCount } = await client.query(
          "SELECT 1 FROM orders WHERE user_uid = $1 AND status NOT IN ('cancelled', 'pending-payment')",
          [req.identity.uid],
        );
        if (rowCount) return res.status(400).json({ error: "FIRSTBITE is only valid on your first order." });
      }
      discount = calculateDiscount(offer, subtotal);
      appliedCoupon = offer.code;
    }

    const charges = calculateOrderCharges(subtotal, discount);
    totalPaise = charges.totalPaise;
    if (totalPaise !== expectedTotalPaise) return res.status(409).json({ error: "The order total changed. Refresh checkout and review it before ordering." });
    ({ rows: orderRows } = await client.query(
      `INSERT INTO orders
        (id, user_uid, restaurant_id, restaurant_name, profile, items, instructions, subtotal, discount, coupon_code,
         total, payment_method, payment_status, status, food_gst_paise, platform_fee_paise, platform_gst_paise)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'pay_on_delivery', 'placed', $13, $14, $15) RETURNING *`,
      [id, req.identity.uid, restaurantId, restaurant.name, JSON.stringify(profile), JSON.stringify(orderItems),
        instructions, subtotal, discount, appliedCoupon, totalPaise / 100, paymentMethod,
        charges.foodGstPaise, charges.platformFeePaise, charges.platformGstPaise],
    ));
    await client.query("COMMIT");
    committed = true;
  } finally {
    try { if (!committed) await client.query("ROLLBACK"); } finally { client.release(); }
  }
  res.status(201).json(mapOrder({ ...orderRows[0], estimated_minutes: restaurant.time }));
}));

app.post("/api/orders/:orderId/payment/verify", ...asyncRoute(async (req, res) => {
  const bodySchema = z.object({
    razorpay_order_id: z.string().min(1),
    razorpay_payment_id: z.string().min(1),
    razorpay_signature: z.string().min(1),
  });
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Payment verification data is incomplete." });
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return res.status(503).json({ error: "Razorpay is not configured." });
  const { razorpay_order_id: gatewayOrderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.data;
  const expected = createHmac("sha256", secret).update(`${gatewayOrderId}|${paymentId}`).digest("hex");
  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(signature);
  if (expectedBuffer.length !== receivedBuffer.length || !timingSafeEqual(expectedBuffer, receivedBuffer)) {
    return res.status(400).json({ error: "Payment signature verification failed." });
  }
  const { rows: matchingOrders } = await pool.query(
    "SELECT id FROM orders WHERE id = $1 AND user_uid = $2 AND razorpay_order_id = $3",
    [req.params.orderId, req.identity.uid, gatewayOrderId],
  );
  if (!matchingOrders[0]) return res.status(404).json({ error: "Payment order was not found." });
  const payment = await requireRazorpay().payments.fetch(paymentId);
  if (payment.id !== paymentId || payment.order_id !== gatewayOrderId || payment.currency !== "INR" || !Number.isInteger(payment.amount)) {
    return res.status(400).json({ error: "Payment details do not match this order." });
  }
  if (payment.status !== "captured") return res.status(409).json({ error: "Payment is not confirmed yet. Check your order status before retrying." });
  const order = await recordCapturedPayment(pool, { gatewayOrderId, paymentId, amount: payment.amount, userId: req.identity.uid });
  if (!order) return res.status(409).json({ error: "The captured payment could not be matched to this order. Contact support." });
  const { rows: restaurantRows } = await pool.query("SELECT time FROM restaurants WHERE id = $1", [order.restaurant_id]);
  res.json(mapOrder({ ...order, estimated_minutes: restaurantRows[0]?.time }));
}));

app.patch("/api/orders/:orderId/cancel", ...asyncRoute(async (req, res) => {
  const { rows } = await pool.query(
    `UPDATE orders SET status = 'cancelled', updated_at = NOW()
     WHERE id = $1 AND user_uid = $2 AND status = 'placed' AND payment_method = 'Cash on delivery'
     RETURNING *`,
    [req.params.orderId, req.identity.uid],
  );
  if (!rows[0]) return res.status(409).json({ error: "This order can no longer be cancelled." });
  const { rows: restaurantRows } = await pool.query("SELECT time FROM restaurants WHERE id = $1", [rows[0].restaurant_id]);
  res.json(mapOrder({ ...rows[0], estimated_minutes: restaurantRows[0]?.time }));
}));

app.get("/api/staff/overview", ...asyncRoute(async (req, res) => {
  const { rows: assignments } = await pool.query(
    `SELECT r.* FROM staff_assignments s JOIN restaurants r ON r.id = s.restaurant_id
     WHERE s.firebase_uid = $1 AND r.active = TRUE ORDER BY r.name`,
    [req.identity.uid],
  );
  if (!assignments.length) return res.status(403).json({ error: "No restaurant staff account is assigned to this phone." });
  const restaurantIds = assignments.map((entry) => entry.id);
  const restaurantsForStaff = await loadRestaurants(
    "SELECT * FROM restaurants WHERE id = ANY($1::text[]) AND active = TRUE ORDER BY name",
    [restaurantIds],
    true,
  );
  const orders = await loadOrders(
    "WHERE o.restaurant_id = ANY($1::text[]) AND o.status != 'pending-payment'",
    [restaurantIds],
  );
  res.json({ restaurants: restaurantsForStaff, orders });
}));

app.patch("/api/staff/restaurants/:restaurantId", ...asyncRoute(async (req, res) => {
  const schema = z.object({ open: z.boolean() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid restaurant update." });
  const { rowCount } = await pool.query(
    "UPDATE restaurants SET open = $3 WHERE id = $1 AND active = TRUE AND EXISTS (SELECT 1 FROM staff_assignments WHERE firebase_uid = $2 AND restaurant_id = $1)",
    [req.params.restaurantId, req.identity.uid, parsed.data.open],
  );
  if (!rowCount) return res.status(403).json({ error: "You cannot change this restaurant." });
  res.json({ ok: true });
}));

app.patch("/api/staff/menu/:itemId", ...asyncRoute(async (req, res) => {
  const schema = z.object({ price: z.number().int().min(1).max(9999).optional(), available: z.boolean().optional() })
    .refine((value) => Object.keys(value).length > 0);
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Provide a valid price or availability update." });
  const { rows } = await pool.query(
    `UPDATE menu_items m SET price = COALESCE($3, m.price), available = COALESCE($4, m.available)
     WHERE m.id = $1 AND m.deleted = FALSE AND EXISTS
       (SELECT 1 FROM staff_assignments s JOIN restaurants r ON r.id = s.restaurant_id
        WHERE s.firebase_uid = $2 AND s.restaurant_id = m.restaurant_id AND r.active = TRUE)
     RETURNING m.*`,
    [req.params.itemId, req.identity.uid, parsed.data.price ?? null, parsed.data.available ?? null],
  );
  if (!rows[0]) return res.status(403).json({ error: "You cannot change this menu item." });
  res.json(toClientMenuItem(rows[0]));
}));

app.get("/api/admin/overview", ...asyncRoute(async (req, res) => {
  if (!isAdmin(req.identity.uid)) return res.status(403).json({ error: "Platform administrator access is required." });
  const [restaurantsResult, orders, usersResult, offersResult] = await Promise.all([
    loadRestaurants(),
    loadOrders("", []),
    pool.query("SELECT firebase_uid AS id, name, phone, email, college, hostel_type AS \"hostelType\", block, room FROM users ORDER BY created_at DESC"),
    pool.query("SELECT * FROM offers WHERE active = TRUE ORDER BY code"),
  ]);
  res.json({
    restaurants: restaurantsResult,
    orders,
    students: usersResult.rows,
    paymentWebhooksConfigured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET),
    offers: offersResult.rows.map((offer) => ({
      code: offer.code, title: offer.title, detail: offer.detail, kind: offer.kind, amount: offer.amount,
      discountType: offer.discount_type, cap: offer.cap, minimum: offer.minimum,
    })),
  });
}));

app.post("/api/admin/restaurants", ...asyncRoute(async (req, res) => {
  if (!isAdmin(req.identity.uid)) return res.status(403).json({ error: "Platform administrator access is required." });
  const schema = z.object({
    id: z.string().min(1).max(100), name: z.string().trim().min(2).max(70),
    campus: z.enum(campusOptions),
    tagline: z.string().max(120).default("A new local favourite, made for campus"),
    cuisines: z.array(z.string().trim().min(1).max(40)).min(1).max(5),
    rating: z.number().min(0).max(5).default(4.5), reviews: z.number().int().min(0).default(0),
    time: z.string().max(30).default("20–30 min"), minOrder: z.number().int().min(0).nullable().default(0),
    open: z.boolean().default(true), featured: z.boolean().default(false), offer: z.string().max(120).default(""),
    image: z.string().max(500).default(""), phone: z.string().max(30).default(""), menuReference: z.array(z.string()).default([]),
    menu: z.array(z.object({
      id: z.string().min(1).max(120), name: z.string().trim().min(1).max(70), description: z.string().max(300).default(""),
      price: z.number().int().min(1).max(9999), category: z.string().trim().min(1).max(40), veg: z.boolean(),
      image: z.string().max(500).default(""), bestseller: z.boolean().default(false), available: z.boolean().default(true),
    })).min(1).max(100),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Restaurant details are invalid.", details: parsed.error.flatten() });
  const { menu, ...restaurant } = parsed.data;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO restaurants (id, name, tagline, cuisines, rating, reviews, time, min_order, open, featured, offer, image, phone, menu_reference, campus)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [restaurant.id, restaurant.name, restaurant.tagline, restaurant.cuisines, restaurant.rating, restaurant.reviews,
        restaurant.time, restaurant.minOrder, restaurant.open, restaurant.featured, restaurant.offer, restaurant.image,
        restaurant.phone, restaurant.menuReference, restaurant.campus],
    );
    for (const item of menu) {
      await client.query(
        `INSERT INTO menu_items (id, restaurant_id, name, description, price, category, veg, image, bestseller, available)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [item.id, restaurant.id, item.name, item.description, item.price, item.category, item.veg, item.image, item.bestseller, item.available],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  res.status(201).json({ ok: true });
}));

app.patch("/api/admin/restaurants/:restaurantId", ...asyncRoute(async (req, res) => {
  if (!isAdmin(req.identity.uid)) return res.status(403).json({ error: "Platform administrator access is required." });
  const schema = z.object({ name: z.string().trim().min(2).max(70).optional(), open: z.boolean().optional() })
    .refine((value) => Object.keys(value).length > 0);
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid restaurant update." });
  const { rows } = await pool.query(
    "UPDATE restaurants SET name = COALESCE($2, name), open = COALESCE($3, open) WHERE id = $1 AND active = TRUE RETURNING id",
    [req.params.restaurantId, parsed.data.name ?? null, parsed.data.open ?? null],
  );
  if (!rows[0]) return res.status(404).json({ error: "Restaurant not found." });
  res.json({ ok: true });
}));

app.delete("/api/admin/restaurants/:restaurantId", ...asyncRoute(async (req, res) => {
  if (!isAdmin(req.identity.uid)) return res.status(403).json({ error: "Platform administrator access is required." });
  const { rowCount } = await pool.query("UPDATE restaurants SET active = FALSE WHERE id = $1 AND active = TRUE", [req.params.restaurantId]);
  if (!rowCount) return res.status(404).json({ error: "Restaurant not found." });
  res.status(204).end();
}));

app.use("/api", createOfferRouter({ pool, authenticate, endpoint, isAdmin }));

app.use((error, _req, res, _next) => {
  console.error(error);
  const status = Number.isInteger(error.status) ? error.status : error.code === "23505" ? 409 : 500;
  const message = error.code === "23505"
    ? "That phone number or identifier is already in use."
    : status === 500 ? "The server could not complete the request." : error.message;
  res.status(status).json({ error: message });
});

async function start() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  const schema = await readFile(path.join(__dirname, "schema.sql"), "utf8");
  await pool.query(schema);
  await seedCatalog(pool);
  await expirePendingPayments(pool);
  setInterval(() => expirePendingPayments(pool).catch((error) => console.error("Could not expire pending payments:", error)), 5000).unref();
  
  // Global error handler
  app.use((error, req, res, next) => {
    console.error("[Global Error Handler]", {
      message: error.message,
      status: error.status || 500,
      path: req.path,
      method: req.method,
      stack: error.stack,
    });
    res.status(error.status || 500).json({ error: error.message || "Internal server error" });
  });

  // SPA fallback - serve index.html for non-API routes
  app.get(/^(?!\/api\/).*/, (_req, res) => {
    res.sendFile(path.join(__dirname, "../dist/index.html"));
  });
  
  const host = process.env.API_HOST || "0.0.0.0";
  app.listen(port, host, () => console.log(`Cravixe API listening on http://${host}:${port}`));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  start().catch((error) => {
    console.error("Unable to start Cravixe API.", error);
    process.exitCode = 1;
  });
}
