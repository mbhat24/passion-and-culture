const CACHE_NAME = "passion-culture-v1";
const CORE_ASSETS = [
  "./",
  "index.html",
  "policies.html",
  "404.html",
  "assets/css/styles.css",
  "assets/js/config.js",
  "assets/js/products.js",
  "assets/js/ui.js",
  "assets/js/shop.js",
  "assets/fonts/fraunces.woff2",
  "assets/fonts/fraunces-italic.woff2",
  "assets/fonts/manrope.woff2",
  "assets/images/logo-mark.svg",
  "assets/images/hero-fruit.jpg",
  "assets/images/bottle-original.png",
  "assets/images/wild-original.jpg",
  "assets/images/ginger-sun.jpg",
  "assets/images/kokum-grove.jpg",
  "assets/images/lemongrass-bloom.jpg",
  "assets/images/founders-four.jpg",
  "assets/images/culture-club.jpg",
  "assets/images/og-image.jpg",
  "favicon.svg",
  "icon-192.png",
  "icon-512.png",
  "apple-touch-icon.png",
  "manifest.webmanifest"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match("index.html")))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      }).catch(() => cached);
    })
  );
});
