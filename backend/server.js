require("dotenv").config();

const crypto = require("node:crypto");
const path = require("node:path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { z } = require("zod");

const catalog = require("./catalog");
const db = require("./db");
const payments = require("./payments");
const notifications = require("./notifications");

const app = express();
const PORT = Number(process.env.PORT || 8787);
const PUBLIC_SITE_URL = (process.env.PUBLIC_SITE_URL || "https://mbhat24.github.io/passion-and-culture").replace(/\/$/, "");
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "";

app.set("trust proxy", 1);

const allowedOrigins = (process.env.CORS_ORIGINS || "http://localhost:8080,http://127.0.0.1:8080,http://127.0.0.1:8085,https://mbhat24.github.io")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = req.get("origin");
  if (!origin) return next();
  const selfOrigin = `${req.protocol}://${req.get("host")}`;
  if (origin === selfOrigin || allowedOrigins.includes(origin)) return next();
  return res.status(403).json({ error: "Origin not allowed by CORS." });
});

app.use(
  cors({
    origin: true,
    methods: ["GET", "POST", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
  })
);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" }
  })
);

app.use(express.json({ limit: "1mb", verify: (req, res, buffer) => { req.rawBody = buffer; } }));

app.use(
  "/api",
  rateLimit({
    windowMs: 60 * 1000,
    limit: Number(process.env.RATE_LIMIT_MAX || 120),
    standardHeaders: "draft-7",
    legacyHeaders: false
  })
);

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function httpError(status, message, details) {
  const error = new Error(message);
  error.status = status;
  if (details) error.details = details;
  return error;
}

function parseBody(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw httpError(
      400,
      "Please check the details and try again.",
      result.error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message }))
    );
  }
  return result.data;
}

function generateReference() {
  const time = Date.now().toString(36).toUpperCase().slice(-6);
  const random = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `PC-${time}${random}`;
}

function publicOrder(order) {
  if (!order) return null;
  return {
    reference: order.reference,
    status: order.status,
    payment_status: order.payment_status,
    payment_provider: order.payment_provider,
    items: order.items,
    subtotal: order.subtotal,
    shipping: order.shipping,
    total: order.total,
    currency: order.currency,
    customer_name: order.customer_name,
    created_at: order.created_at,
    paid_at: order.paid_at
  };
}

function requireAdmin(req, res, next) {
  if (!ADMIN_TOKEN) return res.status(503).json({ error: "Admin access is not configured." });
  const header = req.get("authorization") || "";
  const provided = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const expectedBuffer = Buffer.from(ADMIN_TOKEN, "utf8");
  const providedBuffer = Buffer.from(provided, "utf8");
  if (expectedBuffer.length !== providedBuffer.length || !crypto.timingSafeEqual(expectedBuffer, providedBuffer)) {
    return res.status(401).json({ error: "Unauthorized." });
  }
  return next();
}

const customerSchema = z.object({
  name: z.string().trim().min(2, "Please enter your full name.").max(100),
  phone: z.string().trim().min(10, "Please enter a valid phone number.").max(20).regex(/^[0-9+\-\s()]+$/, "Please enter a valid phone number."),
  email: z.string().trim().max(120).refine((value) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), "Please enter a valid email address.").optional().default(""),
  address: z.string().trim().min(5, "Please enter your full delivery address.").max(220),
  city: z.string().trim().min(2, "Please enter your city or town.").max(80),
  state: z.string().trim().min(2, "Please enter your state.").max(80),
  pincode: z.string().trim().regex(/^\d{6}$/, "Please enter a 6-digit PIN code."),
  notes: z.string().trim().max(500).optional().default("")
});

const orderSchema = z.object({
  items: z.array(
    z.object({
      id: z.string().trim().min(1).max(80),
      qty: z.coerce.number().int().min(1).max(99)
    })
  ).min(1, "Your bag is empty.").max(50),
  customer: customerSchema
});

const verifySchema = z.object({
  reference: z.string().trim().min(3).max(40),
  razorpay_order_id: z.string().trim().min(3).max(120),
  razorpay_payment_id: z.string().trim().min(3).max(120),
  razorpay_signature: z.string().trim().min(10).max(256)
});

const mockCompleteSchema = z.object({ reference: z.string().trim().min(3).max(40) });

const adminUpdateSchema = z.object({
  status: z.enum(["new", "confirmed", "packed", "shipped", "delivered", "cancelled"]).optional(),
  trackingUrl: z.string().trim().max(500).optional(),
  adminNotes: z.string().trim().max(1000).optional()
});

app.get("/", (req, res) => {
  res.json({
    service: "passion-culture-api",
    status: "ok",
    paymentMode: payments.isRazorpayConfigured() ? "razorpay" : (payments.isMockPaymentsAllowed() ? "mock" : "unavailable"),
    docs: "/api/health",
    admin: "/admin"
  });
});

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    service: "passion-culture-api",
    paymentMode: payments.isRazorpayConfigured() ? "razorpay" : (payments.isMockPaymentsAllowed() ? "mock" : "unavailable"),
    time: new Date().toISOString()
  });
});

app.get("/api/products", (req, res) => {
  res.json({ products: catalog.PRODUCTS, freeShippingThreshold: catalog.FREE_SHIPPING_THRESHOLD, flatShippingRate: catalog.FLAT_SHIPPING_RATE });
});

app.post(
  "/api/orders",
  asyncRoute(async (req, res) => {
    const payload = parseBody(orderSchema, req.body);
    const totals = catalog.calculateOrder(payload.items);

    let reference = generateReference();
    for (let attempt = 0; attempt < 5 && db.getOrderByReference(reference); attempt += 1) {
      reference = generateReference();
    }

    const provider = payments.isRazorpayConfigured() ? "razorpay" : (payments.isMockPaymentsAllowed() ? "mock" : null);
    if (!provider) throw httpError(503, "Online payments are not configured yet. Please send your order by email or WhatsApp.");
    let order = db.createOrder({
      reference,
      customer: payload.customer,
      items: totals.lines,
      subtotal: totals.subtotal,
      shipping: totals.shipping,
      total: totals.total,
      paymentProvider: provider
    });

    if (provider === "razorpay") {
      let razorpayOrder;
      try {
        razorpayOrder = await payments.createRazorpayOrder({
          amount: totals.total,
          receipt: reference,
          notes: { reference, customer: payload.customer.name }
        });
      } catch (error) {
        db.markPaymentFailed(order.id, "Could not start Razorpay checkout.");
        throw httpError(502, "Online payment is temporarily unavailable. Please send your order by email or try again.");
      }
      order = db.setRazorpayOrderId(order.id, razorpayOrder.id);
      notifications.sendAdminNewOrder(order).catch(() => {});
      return res.status(201).json({
        order: publicOrder(order),
        payment: payments.buildRazorpayCheckoutConfig({ order, razorpayOrder })
      });
    }

    notifications.sendAdminNewOrder(order).catch(() => {});
    return res.status(201).json({
      order: publicOrder(order),
      payment: {
        provider: "mock",
        mock: true,
        message: "Test payment mode is active. No real money will be charged.",
        mockCheckoutUrl: `${req.protocol}://${req.get("host")}/api/mock-checkout?reference=${encodeURIComponent(order.reference)}`
      }
    });
  })
);

app.post(
  "/api/payments/verify",
  asyncRoute(async (req, res) => {
    const payload = parseBody(verifySchema, req.body);
    const order = db.getOrderByReference(payload.reference);
    if (!order) throw httpError(404, "Order not found.");
    if (order.payment_status === "paid") {
      return res.json({ ok: true, order: publicOrder(order), alreadyPaid: true });
    }
    if (order.razorpay_order_id !== payload.razorpay_order_id) {
      throw httpError(400, "Payment order does not match this order.");
    }

    const valid = payments.verifyPaymentSignature({
      razorpayOrderId: payload.razorpay_order_id,
      razorpayPaymentId: payload.razorpay_payment_id,
      signature: payload.razorpay_signature
    });
    if (!valid) {
      db.addEvent(order.id, "payment_verification_failed", "Razorpay signature verification failed.");
      throw httpError(400, "We could not verify this payment. Please contact us before paying again.");
    }

    const updated = db.markOrderPaid(order.id, { paymentId: payload.razorpay_payment_id, provider: "razorpay" });
    notifications.sendCustomerPaymentConfirmed(updated).catch(() => {});
    return res.json({ ok: true, order: publicOrder(updated) });
  })
);

app.post(
  "/api/payments/mock-complete",
  asyncRoute(async (req, res) => {
    if (!payments.isMockPaymentsAllowed()) throw httpError(403, "Mock payments are disabled in production.");
    const payload = parseBody(mockCompleteSchema, req.body);
    const order = db.getOrderByReference(payload.reference);
    if (!order) throw httpError(404, "Order not found.");
    if (order.payment_status === "paid") return res.json({ ok: true, order: publicOrder(order), alreadyPaid: true });
    const updated = db.markOrderPaid(order.id, { paymentId: `mock_${Date.now()}`, provider: "mock" });
    notifications.sendCustomerPaymentConfirmed(updated).catch(() => {});
    return res.json({ ok: true, order: publicOrder(updated) });
  })
);

app.get("/api/mock-checkout", (req, res) => {
  if (!payments.isMockPaymentsAllowed()) return res.status(403).send("Mock checkout is disabled in production.");
  const reference = String(req.query.reference || "");
  const order = db.getOrderByReference(reference);
  if (!order) return res.status(404).send("Order not found.");
  return res.type("html").send(mockCheckoutHtml(order));
});

app.post("/api/webhooks/razorpay", (req, res) => {
  if (!process.env.RAZORPAY_WEBHOOK_SECRET) {
    return res.status(503).json({ error: "Webhook secret is not configured." });
  }
  const signature = req.get("x-razorpay-signature");
  if (!payments.verifyWebhookSignature(req.rawBody, signature)) {
    return res.status(400).json({ error: "Invalid webhook signature." });
  }

  const event = req.body || {};
  const eventId = event.id || `${event.event || "event"}_${event.created_at || Date.now()}`;
  if (db.hasProcessedWebhook(eventId)) {
    return res.json({ received: true, duplicate: true });
  }

  try {
    if (event.event === "payment.captured" || event.event === "order.paid") {
      const paymentEntity = event.payload && event.payload.payment && event.payload.payment.entity;
      const orderEntity = event.payload && event.payload.order && event.payload.order.entity;
      const razorpayOrderId = (paymentEntity && paymentEntity.order_id) || (orderEntity && orderEntity.id);
      const order = razorpayOrderId ? db.getOrderByRazorpayOrderId(razorpayOrderId) : null;
      if (order) {
        const updated = db.markOrderPaid(order.id, {
          paymentId: (paymentEntity && paymentEntity.id) || razorpayOrderId,
          provider: "razorpay"
        });
        notifications.sendCustomerPaymentConfirmed(updated).catch(() => {});
      }
    } else if (event.event === "payment.failed") {
      const paymentEntity = event.payload && event.payload.payment && event.payload.payment.entity;
      const order = paymentEntity && paymentEntity.order_id ? db.getOrderByRazorpayOrderId(paymentEntity.order_id) : null;
      if (order) {
        db.markPaymentFailed(order.id, (paymentEntity && paymentEntity.error_description) || "Payment failed at Razorpay.");
      }
    }
    db.recordWebhookEvent(eventId, "razorpay");
  } catch (error) {
    console.error("Webhook processing error:", error.message);
    return res.status(500).json({ error: "Webhook processing failed." });
  }

  return res.json({ received: true });
});

app.get("/api/admin/orders", requireAdmin, (req, res) => {
  const { status, payment, search, limit, offset } = req.query;
  const result = db.listOrders({
    status: typeof status === "string" ? status : undefined,
    payment: typeof payment === "string" ? payment : undefined,
    search: typeof search === "string" ? search.trim() : undefined,
    limit: Number(limit || 100),
    offset: Number(offset || 0)
  });
  res.json({ ...result, stats: db.getStats() });
});

app.get("/api/admin/stats", requireAdmin, (req, res) => {
  res.json(db.getStats());
});

app.get("/api/admin/orders/:id", requireAdmin, asyncRoute(async (req, res) => {
  const order = db.getOrderById(Number(req.params.id));
  if (!order) throw httpError(404, "Order not found.");
  res.json({ order, events: db.getOrderEvents(order.id) });
}));

app.patch(
  "/api/admin/orders/:id",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const payload = parseBody(adminUpdateSchema, req.body);
    const id = Number(req.params.id);
    const existing = db.getOrderById(id);
    if (!existing) throw httpError(404, "Order not found.");
    const order = db.updateOrderStatus(id, {
      status: payload.status,
      trackingUrl: payload.trackingUrl,
      adminNotes: payload.adminNotes
    });
    if (payload.status && payload.status !== existing.status && ["shipped", "delivered"].includes(payload.status)) {
      notifications.sendCustomerStatusUpdate(order).catch(() => {});
    }
    res.json({ order, events: db.getOrderEvents(order.id) });
  })
);

app.use("/admin", express.static(path.join(__dirname, "public")));
app.get("/admin", (req, res) => res.sendFile(path.join(__dirname, "public", "admin.html")));
app.get("/admin/", (req, res) => res.sendFile(path.join(__dirname, "public", "admin.html")));

app.use("/api", (req, res) => {
  res.status(404).json({ error: "API route not found." });
});

app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  if (res.headersSent) return next(err);
  return res.status(status).json({
    error: status >= 500 ? "Something went wrong. Please try again." : err.message,
    details: err.details
  });
});

function mockCheckoutHtml(order) {
  const escape = notifications.escapeHtml;
  const lines = order.items
    .map(
      (item) =>
        `<div class="line"><span>${escape(item.name)} × ${item.qty}</span><span>${notifications.formatINR(item.lineTotal)}</span></div>`
    )
    .join("");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Test payment — ${escape(order.reference)} | Passion &amp; Culture</title>
  <style>
    *{box-sizing:border-box} body{margin:0;background:#fbf4e4;color:#1c1720;font-family:system-ui,-apple-system,Segoe UI,sans-serif;line-height:1.6}
    .wrap{max-width:520px;margin:0 auto;padding:40px 20px}
    .card{background:#fff9ee;border:1px solid rgba(26,15,34,.14);border-radius:18px;overflow:hidden;box-shadow:0 24px 60px rgba(26,15,34,.12)}
    .head{background:#1a0f22;color:#fbf4e4;padding:24px 26px}
    .head h1{font-family:Georgia,serif;font-size:28px;margin:0;line-height:1.05}
    .head p{margin:6px 0 0;color:#f4b63f;font-size:11px;letter-spacing:.14em;text-transform:uppercase;font-weight:700}
    .body{padding:26px}
    .badge{display:inline-block;background:#f4b63f;color:#1a0f22;font-size:10px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;padding:6px 10px;border-radius:999px;margin-bottom:14px}
    h2{font-family:Georgia,serif;font-size:30px;line-height:1.05;margin:0 0 8px}
    p{font-size:14px;color:#6f6272;margin:0 0 14px}
    .lines{border-top:1px solid rgba(26,15,34,.14);border-bottom:1px solid rgba(26,15,34,.14);padding:12px 0;margin:14px 0}
    .line{display:flex;justify-content:space-between;gap:16px;font-size:13px;padding:5px 0}
    .total{display:flex;justify-content:space-between;font-size:17px;font-weight:800;color:#1a0f22;margin-top:12px}
    button{width:100%;min-height:52px;border:0;border-radius:999px;background:#f4b63f;color:#1a0f22;font-size:12px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;cursor:pointer;margin-top:18px}
    button:hover{background:#ffcb5c} button:disabled{opacity:.6;cursor:wait}
    .success{display:none;background:#1f5a3c;color:#fbf4e4;border-radius:12px;padding:18px;margin-top:18px;font-size:14px}
    .success strong{display:block;font-family:Georgia,serif;font-size:24px;margin-bottom:4px}
    a{color:#7a234b}
  </style>
</head>
<body>
  <main class="wrap">
    <div class="card">
      <div class="head"><h1>Passion <span style="color:#f4b63f">&amp;</span> Culture</h1><p>Test payment mode</p></div>
      <div class="body">
        <span class="badge">No real money charged</span>
        <h2>Order ${escape(order.reference)}</h2>
        <p>This is a local test checkout. In production, this step opens Razorpay for UPI, cards or netbanking.</p>
        <div class="lines">${lines}</div>
        <div class="line"><span>Subtotal</span><span>${notifications.formatINR(order.subtotal)}</span></div>
        <div class="line"><span>Shipping</span><span>${order.shipping === 0 ? "Free" : notifications.formatINR(order.shipping)}</span></div>
        <div class="total"><span>Total</span><span>${notifications.formatINR(order.total)}</span></div>
        <button id="pay" type="button">Pay now (test mode)</button>
        <div class="success" id="success"><strong>Payment received</strong>Order ${escape(order.reference)} is confirmed. You can close this tab and return to the site.</div>
        <p style="margin-top:18px;font-size:12px"><a href="${escape(PUBLIC_SITE_URL)}">← Back to Passion &amp; Culture</a></p>
      </div>
    </div>
  </main>
  <script>
    const button = document.getElementById('pay');
    const success = document.getElementById('success');
    button.addEventListener('click', async () => {
      button.disabled = true;
      button.textContent = 'Processing test payment...';
      try {
        const response = await fetch('/api/payments/mock-complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reference: ${JSON.stringify(order.reference)} })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Payment failed');
        button.style.display = 'none';
        success.style.display = 'block';
      } catch (error) {
        button.disabled = false;
        button.textContent = 'Try test payment again';
        alert(error.message);
      }
    });
  </script>
</body>
</html>`;
}

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Passion & Culture API listening on http://localhost:${PORT}`);
    console.log(`Payment mode: ${payments.isRazorpayConfigured() ? "Razorpay" : "mock (test)"}`);
  });
}

module.exports = { app, mockCheckoutHtml };
