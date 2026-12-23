const PRODUCTS = [
  { id: "wild-original", name: "Wild Original", category: "Bottle", size: "250 ml", price: 120 },
  { id: "ginger-sun", name: "Ginger Sun", category: "Bottle", size: "250 ml", price: 130 },
  { id: "kokum-grove", name: "Kokum Grove", category: "Bottle", size: "250 ml", price: 140 },
  { id: "lemongrass-bloom", name: "Lemongrass Bloom", category: "Bottle", size: "250 ml", price: 130 },
  { id: "founders-four", name: "The Founders' Four", category: "Pack", size: "4 × 250 ml", price: 460 },
  { id: "culture-club", name: "The Culture Club", category: "Pack", size: "12 × 250 ml", price: 1390 }
];

const PRODUCT_MAP = new Map(PRODUCTS.map((product) => [product.id, product]));
const FREE_SHIPPING_THRESHOLD = Number(process.env.FREE_SHIPPING_THRESHOLD || 999);
const FLAT_SHIPPING_RATE = Number(process.env.FLAT_SHIPPING_RATE || 79);

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function calculateOrder(items) {
  if (!Array.isArray(items) || !items.length) {
    throw badRequest("Your bag is empty.");
  }

  const quantities = new Map();
  for (const item of items) {
    const id = String(item && item.id ? item.id : "");
    const qty = Number(item && item.qty);
    if (!PRODUCT_MAP.has(id)) throw badRequest(`Unknown product: ${id || "(missing)"}`);
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) throw badRequest("Each item quantity must be between 1 and 99.");
    quantities.set(id, (quantities.get(id) || 0) + qty);
  }

  const lines = [...quantities.entries()].map(([id, qty]) => {
    const product = PRODUCT_MAP.get(id);
    return {
      id: product.id,
      name: product.name,
      category: product.category,
      size: product.size,
      price: product.price,
      qty,
      lineTotal: product.price * qty
    };
  });

  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const shipping = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_RATE;
  const total = subtotal + shipping;

  return {
    lines,
    subtotal,
    shipping,
    total,
    currency: "INR",
    freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
    flatShippingRate: FLAT_SHIPPING_RATE
  };
}

module.exports = {
  PRODUCTS,
  PRODUCT_MAP,
  FREE_SHIPPING_THRESHOLD,
  FLAT_SHIPPING_RATE,
  calculateOrder
};
