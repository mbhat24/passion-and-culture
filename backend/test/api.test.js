const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const request = require("supertest");

process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = ":memory:";
process.env.ADMIN_TOKEN = "test-admin-token";
process.env.RATE_LIMIT_MAX = "1000";
process.env.RAZORPAY_KEY_ID = "";
process.env.RAZORPAY_KEY_SECRET = "";
process.env.RAZORPAY_WEBHOOK_SECRET = "";

const { app } = require("../server");
const db = require("../db");
const payments = require("../payments");

const adminAuth = { Authorization: "Bearer test-admin-token" };

function validOrder(overrides = {}) {
  return {
    items: [
      { id: "wild-original", qty: 2 },
      { id: "ginger-sun", qty: 1 }
    ],
    customer: {
      name: "Meera Rao",
      phone: "9876543210",
      email: "meera@example.com",
      address: "12 Temple Street, Near Bus Stand",
      city: "Sirsi",
      state: "Karnataka",
      pincode: "581401",
      notes: "Leave at the gate"
    },
    ...overrides
  };
}

let createdReference = "";
let createdId = 0;

test("health reports mock payment mode", async () => {
  const response = await request(app).get("/api/health").expect(200);
  assert.equal(response.body.ok, true);
  assert.equal(response.body.paymentMode, "mock");
});

test("products endpoint returns the six brews", async () => {
  const response = await request(app).get("/api/products").expect(200);
  assert.equal(response.body.products.length, 6);
  assert.equal(response.body.freeShippingThreshold, 999);
  assert.equal(response.body.flatShippingRate, 79);
});

test("invalid order is rejected", async () => {
  const response = await request(app)
    .post("/api/orders")
    .send({ items: [], customer: {} })
    .expect(400);
  assert.equal(response.body.error, "Please check the details and try again.");
  assert.ok(Array.isArray(response.body.details));
});

test("order totals are calculated server-side and mock payment is returned", async () => {
  const response = await request(app).post("/api/orders").send(validOrder()).expect(201);
  const { order, payment } = response.body;
  createdReference = order.reference;
  assert.match(createdReference, /^PC-[A-Z0-9]+$/);
  assert.equal(order.subtotal, 370);
  assert.equal(order.shipping, 79);
  assert.equal(order.total, 449);
  assert.equal(order.payment_status, "pending");
  assert.equal(order.status, "new");
  assert.equal(payment.provider, "mock");
  assert.equal(payment.mock, true);
  assert.match(payment.mockCheckoutUrl, /\/api\/mock-checkout\?reference=/);

  const saved = db.getOrderByReference(createdReference);
  createdId = saved.id;
  assert.equal(saved.customer_name, "Meera Rao");
  assert.equal(saved.items.length, 2);
});

test("orders over the free-shipping threshold ship free", async () => {
  const response = await request(app)
    .post("/api/orders")
    .send(validOrder({ items: [{ id: "culture-club", qty: 1 }] }))
    .expect(201);
  assert.equal(response.body.order.subtotal, 1390);
  assert.equal(response.body.order.shipping, 0);
  assert.equal(response.body.order.total, 1390);
});

test("mock checkout page renders", async () => {
  const response = await request(app)
    .get(`/api/mock-checkout?reference=${encodeURIComponent(createdReference)}`)
    .expect(200);
  assert.match(response.text, /Test payment mode/);
  assert.match(response.text, new RegExp(createdReference));
});

test("mock payment completes and confirms the order", async () => {
  const response = await request(app)
    .post("/api/payments/mock-complete")
    .send({ reference: createdReference })
    .expect(200);
  assert.equal(response.body.ok, true);
  assert.equal(response.body.order.payment_status, "paid");
  assert.equal(response.body.order.status, "confirmed");
  const saved = db.getOrderByReference(createdReference);
  assert.ok(saved.paid_at);
  assert.ok(saved.razorpay_payment_id.startsWith("mock_"));
});

test("admin routes require a bearer token", async () => {
  await request(app).get("/api/admin/orders").expect(401);
  await request(app).get("/api/admin/orders").set("Authorization", "Bearer wrong").expect(401);
});

test("admin can list orders and see revenue stats", async () => {
  const response = await request(app).get("/api/admin/orders").set(adminAuth).expect(200);
  assert.ok(response.body.orders.length >= 2);
  assert.ok(response.body.orders.some((order) => order.reference === createdReference));
  assert.equal(response.body.stats.revenue, 449);
  assert.ok(response.body.stats.paid >= 1);
});

test("admin can update status, tracking and notes", async () => {
  const response = await request(app)
    .patch(`/api/admin/orders/${createdId}`)
    .set(adminAuth)
    .send({ status: "shipped", trackingUrl: "https://example.com/track/123", adminNotes: "Handed to courier" })
    .expect(200);
  assert.equal(response.body.order.status, "shipped");
  assert.equal(response.body.order.tracking_url, "https://example.com/track/123");
  assert.equal(response.body.order.admin_notes, "Handed to courier");
  assert.ok(response.body.events.some((event) => event.type === "status_updated"));
});

test("status-only updates do not clear tracking or notes", async () => {
  const response = await request(app)
    .patch(`/api/admin/orders/${createdId}`)
    .set(adminAuth)
    .send({ status: "delivered" })
    .expect(200);
  assert.equal(response.body.order.status, "delivered");
  assert.equal(response.body.order.tracking_url, "https://example.com/track/123");
  assert.equal(response.body.order.admin_notes, "Handed to courier");
});

test("admin can read order timeline", async () => {
  const response = await request(app).get(`/api/admin/orders/${createdId}`).set(adminAuth).expect(200);
  assert.equal(response.body.order.reference, createdReference);
  assert.ok(response.body.events.length >= 4);
});

test("webhook is disabled without a webhook secret", async () => {
  await request(app).post("/api/webhooks/razorpay").send({ event: "payment.captured" }).expect(503);
});

test("production without Razorpay disables mock payments", async () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  const health = await request(app).get("/api/health").expect(200);
  assert.equal(health.body.paymentMode, "unavailable");
  await request(app).post("/api/payments/mock-complete").send({ reference: createdReference }).expect(403);
  await request(app).post("/api/orders").send(validOrder()).expect(503);
  process.env.NODE_ENV = previous;
});

test("razorpay webhook marks an order paid and is idempotent", async () => {
  const orderResponse = await request(app)
    .post("/api/orders")
    .send(validOrder({ items: [{ id: "kokum-grove", qty: 1 }] }))
    .expect(201);
  const reference = orderResponse.body.order.reference;
  const saved = db.getOrderByReference(reference);
  const razorpayOrderId = `order_webhook_${saved.id}`;
  db.setRazorpayOrderId(saved.id, razorpayOrderId);

  const previousSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = "webhook_secret";
  const event = {
    id: `evt_test_${saved.id}`,
    event: "payment.captured",
    payload: { payment: { entity: { id: `pay_test_${saved.id}`, order_id: razorpayOrderId } } }
  };
  const raw = Buffer.from(JSON.stringify(event));
  const signature = crypto.createHmac("sha256", "webhook_secret").update(raw).digest("hex");

  await request(app)
    .post("/api/webhooks/razorpay")
    .set("Content-Type", "application/json")
    .set("x-razorpay-signature", "bad-signature")
    .send(JSON.stringify(event))
    .expect(400);

  const first = await request(app)
    .post("/api/webhooks/razorpay")
    .set("Content-Type", "application/json")
    .set("x-razorpay-signature", signature)
    .send(JSON.stringify(event))
    .expect(200);
  assert.equal(first.body.received, true);
  const paid = db.getOrderByReference(reference);
  assert.equal(paid.payment_status, "paid");
  assert.equal(paid.razorpay_payment_id, `pay_test_${saved.id}`);

  const duplicate = await request(app)
    .post("/api/webhooks/razorpay")
    .set("Content-Type", "application/json")
    .set("x-razorpay-signature", signature)
    .send(JSON.stringify(event))
    .expect(200);
  assert.equal(duplicate.body.duplicate, true);
  process.env.RAZORPAY_WEBHOOK_SECRET = previousSecret || "";
});

test("razorpay payment signature verification works", () => {
  const originalSecret = process.env.RAZORPAY_KEY_SECRET;
  process.env.RAZORPAY_KEY_SECRET = "test_secret";
  const orderId = "order_test123";
  const paymentId = "pay_test123";
  const signature = crypto.createHmac("sha256", "test_secret").update(`${orderId}|${paymentId}`).digest("hex");
  assert.equal(payments.verifyPaymentSignature({ razorpayOrderId: orderId, razorpayPaymentId: paymentId, signature }), true);
  assert.equal(payments.verifyPaymentSignature({ razorpayOrderId: orderId, razorpayPaymentId: paymentId, signature: "bad" }), false);
  process.env.RAZORPAY_KEY_SECRET = originalSecret || "";
});

test("razorpay webhook signature verification works", () => {
  const originalSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = "webhook_secret";
  const rawBody = Buffer.from(JSON.stringify({ event: "payment.captured" }));
  const signature = crypto.createHmac("sha256", "webhook_secret").update(rawBody).digest("hex");
  assert.equal(payments.verifyWebhookSignature(rawBody, signature), true);
  assert.equal(payments.verifyWebhookSignature(rawBody, "bad"), false);
  process.env.RAZORPAY_WEBHOOK_SECRET = originalSecret || "";
});

after(() => {
  db.close();
});
