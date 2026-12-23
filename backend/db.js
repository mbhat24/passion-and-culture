const Database = require("better-sqlite3");
const fs = require("node:fs");
const path = require("node:path");

const configuredPath = process.env.DATABASE_PATH || path.join(__dirname, "data", "orders.db");
const databasePath = configuredPath === ":memory:" ? configuredPath : path.resolve(configuredPath);

if (databasePath !== ":memory:") {
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
}

const db = new Database(databasePath);
if (databasePath !== ":memory:") db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reference TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'new',
    payment_status TEXT NOT NULL DEFAULT 'pending',
    payment_provider TEXT NOT NULL DEFAULT 'razorpay',
    razorpay_order_id TEXT,
    razorpay_payment_id TEXT,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    customer_email TEXT,
    address TEXT NOT NULL,
    city TEXT NOT NULL,
    state TEXT NOT NULL,
    pincode TEXT NOT NULL,
    notes TEXT,
    items_json TEXT NOT NULL,
    subtotal INTEGER NOT NULL,
    shipping INTEGER NOT NULL,
    total INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    tracking_url TEXT,
    admin_notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    paid_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_orders_reference ON orders(reference);
  CREATE INDEX IF NOT EXISTS idx_orders_razorpay_order ON orders(razorpay_order_id);
  CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
  CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders(payment_status);
  CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);

  CREATE TABLE IF NOT EXISTS order_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_order_events_order_id ON order_events(order_id);

  CREATE TABLE IF NOT EXISTS webhook_events (
    event_id TEXT PRIMARY KEY,
    provider TEXT NOT NULL,
    processed_at TEXT NOT NULL
  );
`);

const nowIso = () => new Date().toISOString();

function parseOrder(row) {
  if (!row) return null;
  const { items_json: itemsJson, ...rest } = row;
  let items = [];
  try {
    items = JSON.parse(itemsJson);
  } catch (error) {
    items = [];
  }
  return { ...rest, items };
}

function addEvent(orderId, type, message) {
  db.prepare("INSERT INTO order_events (order_id, type, message, created_at) VALUES (?, ?, ?, ?)").run(
    orderId,
    type,
    message,
    nowIso()
  );
}

function createOrder({ reference, customer, items, subtotal, shipping, total, paymentProvider }) {
  const timestamp = nowIso();
  const result = db
    .prepare(
      `INSERT INTO orders (
        reference, status, payment_status, payment_provider,
        customer_name, customer_phone, customer_email,
        address, city, state, pincode, notes,
        items_json, subtotal, shipping, total, currency,
        created_at, updated_at
      ) VALUES (?, 'new', 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR', ?, ?)`
    )
    .run(
      reference,
      paymentProvider,
      customer.name,
      customer.phone,
      customer.email || null,
      customer.address,
      customer.city,
      customer.state,
      customer.pincode,
      customer.notes || null,
      JSON.stringify(items),
      subtotal,
      shipping,
      total,
      timestamp,
      timestamp
    );

  addEvent(result.lastInsertRowid, "order_created", `Order ${reference} created (${paymentProvider}).`);
  return getOrderById(result.lastInsertRowid);
}

function getOrderById(id) {
  return parseOrder(db.prepare("SELECT * FROM orders WHERE id = ?").get(id));
}

function getOrderByReference(reference) {
  return parseOrder(db.prepare("SELECT * FROM orders WHERE reference = ?").get(reference));
}

function getOrderByRazorpayOrderId(razorpayOrderId) {
  return parseOrder(db.prepare("SELECT * FROM orders WHERE razorpay_order_id = ?").get(razorpayOrderId));
}

function setRazorpayOrderId(orderId, razorpayOrderId) {
  db.prepare("UPDATE orders SET razorpay_order_id = ?, updated_at = ? WHERE id = ?").run(
    razorpayOrderId,
    nowIso(),
    orderId
  );
  addEvent(orderId, "razorpay_order_created", `Razorpay order ${razorpayOrderId} created.`);
  return getOrderById(orderId);
}

function markOrderPaid(orderId, { paymentId, provider }) {
  const order = getOrderById(orderId);
  if (!order) return null;
  if (order.payment_status === "paid") return order;

  const timestamp = nowIso();
  db.prepare(
    `UPDATE orders
     SET payment_status = 'paid', status = CASE WHEN status = 'new' THEN 'confirmed' ELSE status END,
         payment_provider = COALESCE(?, payment_provider), razorpay_payment_id = COALESCE(?, razorpay_payment_id),
         paid_at = ?, updated_at = ?
     WHERE id = ?`
  ).run(provider || null, paymentId || null, timestamp, timestamp, orderId);
  addEvent(orderId, "payment_paid", `Payment received via ${provider || order.payment_provider}${paymentId ? ` (${paymentId})` : ""}.`);
  return getOrderById(orderId);
}

function markPaymentFailed(orderId, reason) {
  const order = getOrderById(orderId);
  if (!order || order.payment_status === "paid") return order;
  db.prepare("UPDATE orders SET payment_status = 'failed', updated_at = ? WHERE id = ?").run(nowIso(), orderId);
  addEvent(orderId, "payment_failed", reason || "Payment failed.");
  return getOrderById(orderId);
}

const ALLOWED_STATUSES = ["new", "confirmed", "packed", "shipped", "delivered", "cancelled"];

function updateOrderStatus(orderId, { status, trackingUrl, adminNotes }) {
  const order = getOrderById(orderId);
  if (!order) return null;
  const nextStatus = status || order.status;
  if (!ALLOWED_STATUSES.includes(nextStatus)) {
    const error = new Error("Invalid order status.");
    error.status = 400;
    throw error;
  }
  const nextTracking = trackingUrl === undefined ? order.tracking_url : trackingUrl || null;
  const nextNotes = adminNotes === undefined ? order.admin_notes : adminNotes || null;
  db.prepare(
    "UPDATE orders SET status = ?, tracking_url = ?, admin_notes = ?, updated_at = ? WHERE id = ?"
  ).run(nextStatus, nextTracking, nextNotes, nowIso(), orderId);
  if (nextStatus !== order.status) {
    addEvent(orderId, "status_updated", `Status changed from ${order.status} to ${nextStatus}.`);
  }
  return getOrderById(orderId);
}

function listOrders({ status, payment, search, limit = 100, offset = 0 } = {}) {
  const conditions = [];
  const params = [];
  if (status && status !== "all") {
    conditions.push("status = ?");
    params.push(status);
  }
  if (payment && payment !== "all") {
    conditions.push("payment_status = ?");
    params.push(payment);
  }
  if (search) {
    conditions.push("(reference LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ? OR customer_email LIKE ?)");
    const term = `%${search}%`;
    params.push(term, term, term, term);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 100));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const rows = db
    .prepare(`SELECT * FROM orders ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...params, safeLimit, safeOffset);
  const countRow = db.prepare(`SELECT COUNT(*) AS count FROM orders ${where}`).get(...params);
  return { orders: rows.map(parseOrder), total: countRow.count };
}

function getOrderEvents(orderId) {
  return db.prepare("SELECT * FROM order_events WHERE order_id = ? ORDER BY id ASC").all(orderId);
}

function getStats() {
  const total = db.prepare("SELECT COUNT(*) AS count FROM orders").get().count;
  const paid = db.prepare("SELECT COUNT(*) AS count FROM orders WHERE payment_status = 'paid'").get().count;
  const pending = db.prepare("SELECT COUNT(*) AS count FROM orders WHERE payment_status = 'pending'").get().count;
  const failed = db.prepare("SELECT COUNT(*) AS count FROM orders WHERE payment_status = 'failed'").get().count;
  const revenue = db.prepare("SELECT COALESCE(SUM(total), 0) AS sum FROM orders WHERE payment_status = 'paid'").get().sum;
  const newOrders = db.prepare("SELECT COUNT(*) AS count FROM orders WHERE status = 'new'").get().count;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayOrders = db.prepare("SELECT COUNT(*) AS count FROM orders WHERE created_at >= ?").get(today.toISOString()).count;
  return { total, paid, pending, failed, revenue, newOrders, todayOrders };
}

function hasProcessedWebhook(eventId) {
  return Boolean(db.prepare("SELECT 1 FROM webhook_events WHERE event_id = ?").get(eventId));
}

function recordWebhookEvent(eventId, provider) {
  db.prepare("INSERT OR IGNORE INTO webhook_events (event_id, provider, processed_at) VALUES (?, ?, ?)").run(
    eventId,
    provider,
    nowIso()
  );
}

function close() {
  db.close();
}

module.exports = {
  db,
  ALLOWED_STATUSES,
  createOrder,
  getOrderById,
  getOrderByReference,
  getOrderByRazorpayOrderId,
  setRazorpayOrderId,
  markOrderPaid,
  markPaymentFailed,
  updateOrderStatus,
  listOrders,
  getOrderEvents,
  getStats,
  hasProcessedWebhook,
  recordWebhookEvent,
  addEvent,
  close
};
