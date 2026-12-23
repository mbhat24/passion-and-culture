const crypto = require("node:crypto");
const Razorpay = require("razorpay");

function isRazorpayConfigured() {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

function isMockPaymentsAllowed() {
  return process.env.ALLOW_MOCK_PAYMENTS === "true" || process.env.NODE_ENV !== "production";
}

function getRazorpayClient() {
  if (!isRazorpayConfigured()) return null;
  return new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET
  });
}

async function createRazorpayOrder({ amount, receipt, notes }) {
  const client = getRazorpayClient();
  if (!client) throw new Error("Razorpay is not configured.");
  return client.orders.create({
    amount: Math.round(Number(amount) * 100),
    currency: "INR",
    receipt: String(receipt).slice(0, 40),
    notes: notes || {},
    payment_capture: 1
  });
}

function verifyPaymentSignature({ razorpayOrderId, razorpayPaymentId, signature }) {
  if (!process.env.RAZORPAY_KEY_SECRET) return false;
  if (!razorpayOrderId || !razorpayPaymentId || !signature) return false;
  const expected = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest("hex");
  const expectedBuffer = Buffer.from(expected, "utf8");
  const receivedBuffer = Buffer.from(String(signature), "utf8");
  if (expectedBuffer.length !== receivedBuffer.length) return false;
  return crypto.timingSafeEqual(expectedBuffer, receivedBuffer);
}

function verifyWebhookSignature(rawBody, signature) {
  if (!process.env.RAZORPAY_WEBHOOK_SECRET) return false;
  if (!rawBody || !signature) return false;
  const expected = crypto
    .createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
    .digest("hex");
  const expectedBuffer = Buffer.from(expected, "utf8");
  const receivedBuffer = Buffer.from(String(signature), "utf8");
  if (expectedBuffer.length !== receivedBuffer.length) return false;
  return crypto.timingSafeEqual(expectedBuffer, receivedBuffer);
}

function buildRazorpayCheckoutConfig({ order, razorpayOrder }) {
  return {
    provider: "razorpay",
    keyId: process.env.RAZORPAY_KEY_ID,
    razorpayOrderId: razorpayOrder.id,
    amount: razorpayOrder.amount,
    currency: razorpayOrder.currency || "INR",
    name: "Passion & Culture",
    description: `Order ${order.reference} · small-batch kombucha`,
    prefill: {
      name: order.customer_name,
      email: order.customer_email || "",
      contact: order.customer_phone
    },
    notes: {
      reference: order.reference
    },
    theme: { color: "#F4B63F" }
  };
}

module.exports = {
  isRazorpayConfigured,
  isMockPaymentsAllowed,
  getRazorpayClient,
  createRazorpayOrder,
  verifyPaymentSignature,
  verifyWebhookSignature,
  buildRazorpayCheckoutConfig
};
