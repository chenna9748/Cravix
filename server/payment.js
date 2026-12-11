export async function expirePendingPayments(pool) {
  await pool.query(
    `UPDATE orders SET status = 'cancelled', payment_status = 'failed',
       payment_expires_at = COALESCE(payment_expires_at, created_at + INTERVAL '2 minutes'), updated_at = NOW()
     WHERE status = 'pending-payment' AND COALESCE(payment_expires_at, created_at + INTERVAL '2 minutes') <= NOW()`,
  );
}

export async function recordCapturedPayment(pool, { gatewayOrderId, paymentId, amount, userId = null }) {
  const { rows } = await pool.query(
    `UPDATE orders SET
       status = CASE
         WHEN status = 'pending-payment' AND COALESCE(payment_expires_at, created_at + INTERVAL '2 minutes') > NOW() THEN 'placed'
         WHEN status = 'pending-payment' OR (status = 'cancelled' AND payment_status = 'failed') THEN 'cancelled'
         ELSE status END,
       payment_status = CASE
         WHEN status = 'pending-payment' AND COALESCE(payment_expires_at, created_at + INTERVAL '2 minutes') > NOW() THEN 'paid'
         WHEN status = 'pending-payment' OR (status = 'cancelled' AND payment_status = 'failed') THEN 'refund_required'
         ELSE payment_status END,
       payment_expires_at = CASE WHEN status = 'pending-payment' THEN COALESCE(payment_expires_at, created_at + INTERVAL '2 minutes') ELSE payment_expires_at END,
       razorpay_payment_id = COALESCE(razorpay_payment_id, $2), updated_at = NOW()
     WHERE razorpay_order_id = $1 AND total * 100 = $3
       AND ($4::text IS NULL OR user_uid = $4)
       AND (razorpay_payment_id IS NULL OR razorpay_payment_id = $2)
       AND (status = 'pending-payment'
         OR (status = 'cancelled' AND payment_status = 'failed' AND payment_expires_at IS NOT NULL)
         OR (razorpay_payment_id = $2 AND payment_status IN ('paid', 'refund_required')))
     RETURNING *`,
    [gatewayOrderId, paymentId, amount, userId],
  );
  return rows[0];
}
import { createHmac, timingSafeEqual } from "node:crypto";

export function createPaymentWebhook(pool, getSecret) {
  return async (req, res) => {
    const secret = getSecret();
    if (!secret) return res.status(503).json({ error: "Razorpay webhook is not configured." });
    const received = req.get("x-razorpay-signature") || "";
    const expected = createHmac("sha256", secret).update(req.body).digest("hex");
    const receivedBuffer = Buffer.from(received);
    const expectedBuffer = Buffer.from(expected);
    if (receivedBuffer.length !== expectedBuffer.length || !timingSafeEqual(receivedBuffer, expectedBuffer)) {
      return res.status(400).json({ error: "Invalid webhook signature." });
    }

    const event = JSON.parse(req.body.toString("utf8"));
    const payment = event.payload?.payment?.entity;
    const providerOrderId = payment?.order_id || event.payload?.order?.entity?.id;
    if (["payment.captured", "order.paid"].includes(event.event)) {
      if (!providerOrderId || !payment?.id || payment.currency !== "INR" || !Number.isInteger(payment.amount)) {
        return res.status(400).json({ error: "Captured payment details are incomplete or invalid." });
      }
      const updated = await recordCapturedPayment(pool, { gatewayOrderId: providerOrderId, paymentId: payment.id, amount: payment.amount });
      if (!updated) return res.status(409).json({ error: "Captured payment could not be matched to an order." });
    } else if (providerOrderId && event.event === "payment.failed") {
      await pool.query(
        `UPDATE orders SET status = 'cancelled', payment_status = 'failed',
         payment_expires_at = COALESCE(payment_expires_at, created_at + INTERVAL '2 minutes'), updated_at = NOW()
         WHERE razorpay_order_id = $1 AND status = 'pending-payment'`,
        [providerOrderId],
      );
    }
    return res.json({ received: true });
  };
}

