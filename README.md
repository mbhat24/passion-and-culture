# Passion & Culture — Small-Batch Kombucha from Sirsi

**Brand:** Passion & Culture  
**Tagline:** Wild passion. Living culture.  
**Founder & CEO:** Ranjita Hegde  
**Home:** Sirsi, Uttara Kannada, Karnataka — in the Western Ghats.

A complete, production-ready brand and storefront for a biotechnologist-led passion fruit kombucha business.

**Live site:** https://mbhat24.github.io/passion-and-culture/  
**Repository:** https://github.com/mbhat24/passion-and-culture

## Brand idea

Passion & Culture is built around a double meaning:

- **Passion** — passion fruit, the golden fruit of the Western Ghats, and the obsession behind a small craft brewery.
- **Culture** — the living SCOBY culture that ferments every bottle, and the culture of Sirsi and the Western Ghats.

Founded by **Ranjita Hegde**, who holds an MSc in Biotechnology and has industry experience as a biotechnology intern. She grew up in a family with a strong tradition of education, where learning and curiosity were part of everyday life. Her lab discipline — measured temperatures, healthy cultures, pH checks and patient tasting — is a core part of the brand story. The brand deliberately avoids health claims and focuses on taste, craft, transparency and responsible drinking.

## What's included

- Custom brand identity: logo mark, favicons, PWA icons, Open Graph image and product bottle illustrations.
- Deep plum, passion-fruit gold, botanical green and cream visual system with Fraunces and Manrope.
- Hero, brand manifesto, brand story, science/process section, founder story, **founder's note**, serving ritual, ingredient transparency, FAQ and contact.
- Six products: four 250 ml brews and two curated packs.
- Search, category filters, sorting, quick-view details and persistent shopping bag.
- Checkout that supports **secure online payments via Razorpay** when the backend is connected, with email/WhatsApp ordering as a fallback.
- Founding-batch enquiry form that opens a pre-filled email.
- Shipping, storage, safety, ingredients, privacy, terms and image-credit policies.
- Local SEO metadata, JSON-LD, sitemap, robots.txt, 404 page, PWA manifest and service worker.
- **Backend API** in `backend/`: server-side pricing, SQLite orders, Razorpay orders + signature verification, webhook handling, mock payment mode, Resend email notifications and an admin order desk at `/admin`.
- **Marketing playbook** in `MARKETING.md`: manifesto, founder story, launch campaign, content calendar, social scripts, email flows and stockist pitch.
- **Global research & growth plan** in `GLOBAL_GROWTH.md`: market sizing, export/regulatory notes, diaspora strategy, market prioritization and a 90-day global action plan.
- GitHub Actions validation workflow and a launch checklist.

## Run locally

No build step is required.

```bash
cd passionfruit-kombucha
python3 -m http.server 8080
```

Open http://localhost:8080.

### Run the payment backend locally

```bash
cd backend
cp .env.example .env
# set ADMIN_TOKEN in .env
npm install
npm run dev
```

API: http://localhost:8787 · Admin: http://localhost:8787/admin

Without Razorpay keys, the backend runs in **mock payment mode** (safe for local testing; disabled automatically in production unless explicitly enabled). To connect the storefront locally, set `apiBaseUrl: "http://127.0.0.1:8787"` in `assets/js/config.js`. See `backend/README.md` for Razorpay setup and deployment.

## Personalise before launch

### 1. Contact and ordering

Edit `assets/js/config.js`:

```js
window.PASSION_CULTURE = Object.freeze({
  brandName: "Passion & Culture",
  email: "mbhat648@gmail.com",
  whatsappNumber: "", // e.g. "919876543210" — enables WhatsApp order buttons
  instagramUrl: "",
  fssaiLicense: "",   // add when issued; shown in the footer automatically
  apiBaseUrl: "",     // e.g. "https://passion-culture-api.onrender.com" — enables online payments
  freeShippingThreshold: 999,
  flatShippingRate: 79,
  siteUrl: "https://mbhat24.github.io/passion-and-culture/"
});
```

- **Email** is currently used for orders, enquiries and policy contact.
- **WhatsApp** is optional. Add the number in international format without `+` and checkout will show a “Send on WhatsApp” button.
- **FSSAI licence** is optional in config; when added it appears in the footer. Do not display a licence number until it is actually issued.
- **`apiBaseUrl`** is optional. Leave it blank for email/WhatsApp-only ordering. When set to a deployed backend, checkout adds “Pay securely online” via Razorpay and keeps email/WhatsApp as fallbacks.

### 2. Products and pricing

Edit `assets/js/products.js`. Each product supports:

`id`, `name`, `category`, `size`, `price`, `mrp`, `badge`, `flavor`, `tasting`, `image`, `alt`, `description`, `ingredients`, `serving`, `storage`, `details`.

Current recipes, prices and bottle labels are demo content. Replace them with the real recipes, lab-verified details and actual packaging before accepting orders. The founder portrait (`assets/images/founder-ranjita-portrait.jpg`) is supplied by Ranjita Hegde. The background was replaced and the saree colour-graded for a professional studio portrait; her face is unaltered. Keep her face untouched when replacing or re-cropping it.

### 3. Real product photos

Replace images in `assets/images/`:

- Product images: `720 × 900` (4:5), JPG.
- Hero image: `1200 × 1500` (4:5), JPG.
- Story/science images: `900 × 1125` (4:5), JPG.
- Product bottle illustrations: original brand assets; replace with real bottle photos when available.

Keep the filenames or update the paths in `assets/js/products.js` and `index.html`. Current photography is illustrative stock imagery — see `CREDITS.md`.

### 4. Compliance and business details

- **FSSAI:** Confirm the correct FSSAI registration/licence category for a home-based kombucha business in Karnataka before selling. Add the licence number to `assets/js/config.js` when issued and display it on labels and the website as required.
- **Labelling:** Check FSSAI packaging and labelling rules for your final recipes, including ingredient order, net quantity, best-before date, storage instructions, allergen declarations, alcohol/trace-alcohol statements and the required vegetarian/non-vegetarian mark.
- **Alcohol:** Kombucha can contain trace alcohol. Keep the safety wording in the FAQ and policies, and verify the final product's alcohol content with a lab if needed.
- **Health claims:** Do not add claims that kombucha treats, cures or prevents any disease. The site intentionally avoids them.
- **Home kitchen:** Confirm local municipal/health permissions for a home food business in Sirsi.
- **Trademark and domain:** “Passion & Culture” is a working brand name. Before investing in packaging, run an IP India trademark search (Class 32) and check domain/social handle availability.
- **Address:** The site intentionally does not publish a home street address; keep pickup by appointment only.
- **Custom domain:** If you add one, update canonical/Open Graph URLs in `index.html`, `policies.html`, `sitemap.xml` and `robots.txt`.

### 5. Online payments and the backend

The backend lives in `backend/`. It is a separate Node.js service, because GitHub Pages cannot run server-side payment code.

- **Local / mock mode:** works without Razorpay keys; use it to test the full order → payment → confirmation → admin flow.
- **Razorpay mode:** set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`. Add the webhook URL `https://<api-host>/api/webhooks/razorpay` in Razorpay and subscribe to `payment.captured`, `order.paid` and `payment.failed`.
- **Admin dashboard:** `/admin` with `ADMIN_TOKEN`; confirm payments, pack/ship orders, add tracking links and notes, and view the order timeline.
- **Email notifications:** optional Resend integration for admin new-order alerts, customer payment confirmations and shipping updates.
- **Production guard:** mock payments are disabled in production unless `ALLOW_MOCK_PAYMENTS=true`; configure Razorpay before going live.
- **Data:** SQLite needs a persistent disk/volume. Use the included `Dockerfile` or `render.yaml`, or move to Postgres for a larger deployment.
- **Secrets:** never commit `.env` or Razorpay keys. The static frontend only receives the public Razorpay `key_id` from the backend at checkout time.

See `backend/README.md` for the full API, environment variables, Razorpay onboarding and deployment steps.

## How ordering works

The storefront is static, with an optional payment backend:

1. Customer adds brews to the bag.
2. Customer opens “Complete order”, fills in delivery details and reviews the order summary.
3. **If the backend is connected:** the customer can pay securely via Razorpay (UPI, cards, netbanking). The backend verifies the signature, marks the order paid, stores it and notifies the team/customer. Email and WhatsApp remain available as fallbacks.
4. **If the backend is not connected or payment fails:** the order opens in the customer's email app (or WhatsApp if configured) as a ready-to-send message.
5. The brewery confirms availability, payment and delivery personally.

The bag lives only in the visitor's browser using `localStorage`. Order data is stored on the backend only when online checkout is used.

## Deployment

The site is deployed with GitHub Pages from the `main` branch root.

- Repository: https://github.com/mbhat24/passion-and-culture
- URL: https://mbhat24.github.io/passion-and-culture/

Any push to `main` updates the live site automatically. `.nojekyll` is included so GitHub Pages serves the static files directly.

The backend is deployed separately. Use `backend/Dockerfile` or `backend/render.yaml`, set the environment variables, then add the API URL to `apiBaseUrl` in `assets/js/config.js` and push the static site. Keep the backend's `CORS_ORIGINS` set to `https://mbhat24.github.io`.

## Project structure

```
passionfruit-kombucha/
├── index.html
├── policies.html
├── 404.html
├── manifest.webmanifest
├── sw.js
├── robots.txt
├── sitemap.xml
├── favicon.svg
├── icon-192.png
├── icon-512.png
├── apple-touch-icon.png
├── assets/
│   ├── css/styles.css
│   ├── fonts/
│   ├── images/
│   └── js/
│       ├── config.js
│       ├── products.js
│       ├── ui.js
│       └── shop.js
├── backend/
│   ├── server.js
│   ├── catalog.js
│   ├── db.js
│   ├── payments.js
│   ├── notifications.js
│   ├── public/          # admin dashboard
│   ├── test/            # API tests
│   ├── Dockerfile
│   ├── render.yaml
│   ├── .env.example
│   └── README.md
├── scripts/validate.mjs
├── .github/workflows/validate.yml
├── MARKETING.md
├── GLOBAL_GROWTH.md
├── CREDITS.md
└── README.md
```

Run `node scripts/validate.mjs` to check local links, anchors, images, product IDs, backend catalogue parity and JavaScript syntax. The same check, plus the backend API test suite, runs in GitHub Actions on every push and pull request.

## Launch checklist

- [ ] Confirm the brand name, trademark search and domain/social handles.
- [ ] Add the real business email and WhatsApp number in `assets/js/config.js`.
- [ ] Create a Razorpay account, complete KYC and generate live keys.
- [ ] Deploy the backend with a persistent disk and set all environment variables.
- [ ] Configure the Razorpay webhook URL and secret.
- [ ] Set `apiBaseUrl` in `assets/js/config.js` and test a real ₹1 order in live mode.
- [ ] Complete FSSAI registration and add the licence number.
- [ ] Finalise recipes, nutrition/lab testing, shelf life and alcohol content.
- [ ] Replace demo products, prices and descriptions with real details.
- [ ] Replace stock photography with real brewery and bottle photos.
- [ ] Confirm shipping, delivery, pickup and payment practices.
- [ ] Test an order end-to-end on a phone.
- [ ] Never commit API keys or GitHub tokens to this repository. If a token is ever shared in chat or logs, revoke and rotate it immediately.

## Image credits

Photography is used under the Unsplash License as illustrative styling imagery. Full credits are in [CREDITS.md](CREDITS.md) and on `policies.html#credits`.
