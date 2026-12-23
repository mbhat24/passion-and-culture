import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];

function fail(message) {
  failures.push(message);
}

function fileExists(relativePath) {
  return existsSync(resolve(root, relativePath));
}

const requiredFiles = [
  "index.html",
  "policies.html",
  "404.html",
  "manifest.webmanifest",
  "robots.txt",
  "sitemap.xml",
  "sw.js",
  "favicon.svg",
  "icon-192.png",
  "icon-512.png",
  "apple-touch-icon.png",
  "assets/css/styles.css",
  "assets/js/config.js",
  "assets/js/products.js",
  "assets/js/ui.js",
  "assets/js/shop.js",
  "assets/images/logo-mark.svg",
  "assets/images/hero-fruit.jpg",
  "assets/images/bottle-original.png",
  "assets/images/og-image-founder.jpg",
  "assets/images/founder-ranjita-portrait.jpg",
  "assets/images/wild-original.jpg",
  "assets/images/ginger-sun.jpg",
  "assets/images/kokum-grove.jpg",
  "assets/images/lemongrass-bloom.jpg",
  "assets/images/founders-four.jpg",
  "assets/images/culture-club.jpg",
  "MARKETING.md",
  "GLOBAL_GROWTH.md",
  "backend/server.js",
  "backend/catalog.js",
  "backend/db.js",
  "backend/payments.js",
  "backend/notifications.js",
  "backend/public/admin.html",
  "backend/public/admin.js",
  "backend/public/admin.css",
  "backend/test/api.test.js",
  "backend/package.json",
  "backend/package-lock.json",
  "backend/.env.example",
  "backend/README.md"
];

requiredFiles.forEach((file) => {
  if (!fileExists(file)) fail(`Missing required file: ${file}`);
});

const htmlFiles = ["index.html", "policies.html", "404.html"];
const idMap = new Map();

htmlFiles.forEach((file) => {
  const html = readFileSync(resolve(root, file), "utf8");
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (duplicates.length) fail(`${file}: duplicate IDs: ${[...new Set(duplicates)].join(", ")}`);
  idMap.set(file, new Set(ids));

  const localReferences = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  localReferences.forEach((reference) => {
    if (/^(?:https?:|mailto:|tel:|data:|#)/.test(reference)) return;
    const [pathPart, hash] = reference.split("#");
    const cleanPath = pathPart.split("?")[0];
    if (cleanPath && !fileExists(cleanPath)) fail(`${file}: missing local target: ${reference}`);
    if (hash && !cleanPath && !idMap.get(file).has(hash)) fail(`${file}: missing anchor: #${hash}`);
  });

  [...html.matchAll(/href="#([^"]+)"/g)].forEach((match) => {
    if (!idMap.get(file).has(match[1])) fail(`${file}: missing anchor: #${match[1]}`);
  });

  [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].forEach((match, index) => {
    try {
      JSON.parse(match[1]);
    } catch (error) {
      fail(`${file}: invalid JSON-LD block ${index + 1}: ${error.message}`);
    }
  });
});

const productsSource = readFileSync(resolve(root, "assets/js/products.js"), "utf8");
const productIds = [...productsSource.matchAll(/\bid:\s*"([^"]+)"/g)].map((match) => match[1]);
const duplicateProductIds = productIds.filter((id, index) => productIds.indexOf(id) !== index);
if (duplicateProductIds.length) fail(`Duplicate product IDs: ${[...new Set(duplicateProductIds)].join(", ")}`);
if (!productIds.length) fail("No products found in assets/js/products.js");

[...productsSource.matchAll(/image:\s*"([^"]+)"/g)].forEach((match) => {
  if (!fileExists(match[1])) fail(`Missing product image: ${match[1]}`);
});

const backendCatalog = readFileSync(resolve(root, "backend/catalog.js"), "utf8");
const backendIds = [...backendCatalog.matchAll(/\{\s*id:\s*"([^"]+)"/g)].map((match) => match[1]);
const frontendSet = [...new Set(productIds)].sort();
const backendSet = [...new Set(backendIds)].sort();
if (JSON.stringify(frontendSet) !== JSON.stringify(backendSet)) {
  fail(`Product catalogue mismatch: frontend [${frontendSet.join(", ")}] vs backend [${backendSet.join(", ")}]`);
}

try {
  JSON.parse(readFileSync(resolve(root, "manifest.webmanifest"), "utf8"));
} catch (error) {
  fail(`manifest.webmanifest is not valid JSON: ${error.message}`);
}

["assets/js/config.js", "assets/js/products.js", "assets/js/ui.js", "assets/js/shop.js", "sw.js"].forEach((file) => {
  try {
    execFileSync(process.execPath, ["--check", resolve(root, file)], { stdio: "pipe" });
  } catch (error) {
    fail(`${file}: JavaScript syntax check failed`);
  }
});

if (failures.length) {
  console.error("Validation failed:\n");
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}

console.log(`Validation passed: ${requiredFiles.length} required files, ${htmlFiles.length} HTML pages, ${productIds.length} products.`);
