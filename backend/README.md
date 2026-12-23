# Passion & Culture API

A small, production-minded backend for orders, Razorpay payments, webhooks, email notifications and an admin order desk.

The static site keeps working without this backend. When `apiBaseUrl` is set in `assets/js/config.js`, checkout adds a “Pay securely online” option and falls back to email/WhatsApp if the API is unavailable.

## What it does

- Validates orders and recalculates prices/shipping **server-side**
- Stores orders and order events in SQLite
- Creates Razorpay orders and verifies payment signatures
- Receives Razorpay webhooks (signature-verified and idempotent)
- Runs a **mock payment mode** when Razorpay keys are absent, so the full flow can be tested locally
- Sends optional email notifications through Resend (admin new-order + customer confirmation + shipping update)
- Serves an admin dashboard at `/admin` with order status, tracking links, notes and timelines
- Includes rate limiting, CORS allowlist, Helmet headers and input validation

## Run locally

```bash
cd backend
cp .env.example .env
# edit ADMIN_TOKEN and other values
npm install
npm run dev
```

API: http://localhost:8787  
Health: http://localhost:8787/api/health  
Admin: http://localhost:8787/admin

In local mock mode, `POST /api/orders` returns a test checkout URL and the storefront completes the test payment directly. Clicking “Pay now (test mode)” on the mock checkout page also marks the order paid and sends the confirmation flow. Mock mode is automatically disabled in production unless `ALLOW_MOCK_PAYMENTS=true`.

## Environment variables

See `.env.example`. Key values:

| Variable | Purpose |
| --- | --- |
| `ADMIN_TOKEN` | Bearer token for `/api/admin/*` and the `/admin` dashboard |
| `DATABASE_PATH` | SQLite file path; use `:memory:` for tests |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins (same-origin admin is allowed automatically) |
| `ALLOW_MOCK_PAYMENTS` | Set `true` only for controlled demos; mock mode is automatically off in production |
| `PUBLIC_SITE_URL` | Public storefront URL |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Razorpay API keys; leave blank for mock mode |
| `RAZORPAY_WEBHOOK_SECRET` | Webhook secret configured in Razorpay |
| `RESEND_API_KEY` / `ORDER_EMAIL_FROM` | Optional Resend email notifications |
| `ORDER_NOTIFICATION_EMAIL` | Where new-order alerts are sent |

## Going live with Razorpay

1. Create a Razorpay account and complete KYC/business verification.
2. Generate **test mode** API keys first and add them to `.env`.
3. Set the webhook URL in Razorpay to:
   `https://<your-api-host>/api/webhooks/razorpay`
   and subscribe to `payment.captured`, `order.paid`, `payment.failed`.
4. Add the webhook secret to `RAZORPAY_WEBHOOK_SECRET`.
5. Test with Razorpay test cards/UPI. Confirm orders become `paid` and the admin timeline records the payment.
6. Switch to live keys only after testing. Never put Razorpay secrets in the static frontend.

## Deploy

The included `Dockerfile` works on any Node 22 host. `render.yaml` is a starter Render blueprint with a persistent disk for SQLite.

**Important:** SQLite needs a persistent disk/volume. On an ephemeral free tier, order data can be lost on redeploy. For production, use a host with a persistent disk, or move the `orders` table to Postgres later.

After deploying, set `apiBaseUrl` in the frontend `assets/js/config.js` to your API URL (for example `https://passion-culture-api.onrender.com`) and redeploy the static site.

## API overview

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/health` | none | Service/payment mode status |
| GET | `/api/products` | none | Server-side catalogue and shipping rules |
| POST | `/api/orders` | none | Validate cart, create order, start payment |
| POST | `/api/payments/verify` | none | Verify Razorpay checkout signature |
| POST | `/api/webhooks/razorpay` | signature | Receive Razorpay events |
| POST | `/api/payments/mock-complete` | none (mock mode only) | Mark a test order paid |
| GET | `/api/mock-checkout?reference=...` | none (mock mode only) | Test checkout page |
| GET | `/api/admin/orders` | Bearer | List/filter orders + stats |
| GET | `/api/admin/stats` | Bearer | Dashboard stats |
| GET | `/api/admin/orders/:id` | Bearer | Order + event timeline |
| PATCH | `/api/admin/orders/:id` | Bearer | Update status, tracking, notes |

## Tests

```bash
cd backend
npm test
```

The test suite uses an in-memory SQLite database and mock payment mode.
