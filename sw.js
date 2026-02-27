/**
 * public/sw.js
 * Service Worker — THE GAME Sovereign PWA
 * Cache-first strategy for static assets, network-first for API
 */

const CACHE_NAME = "the-game-v1.0.0";
const STATIC_ASSETS = [
  "/",
  "/dashboard",
  "/daily",
  "/skills",
  "/financial",
  "/network",
  "/constitution",
  "/analytics",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

// ─── INSTALL ──────────────────────────────────────────────────────────────────

self.addEventListener("install", (event) => {
  console.log("[SW] Installing v1.0.0");
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log("[SW] Caching static assets");
      return cache.addAll(STATIC_ASSETS.map(url => new Request(url, { cache: "reload" })));
    }).then(() => self.skipWaiting())
  );
});

// ─── ACTIVATE ─────────────────────────────────────────────────────────────────

self.addEventListener("activate", (event) => {
  console.log("[SW] Activating");
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => {
            console.log("[SW] Deleting old cache:", key);
            return caches.delete(key);
          })
      )
    ).then(() => self.clients.claim())
  );
});

// ─── FETCH ────────────────────────────────────────────────────────────────────

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip cross-origin requests
  if (url.origin !== location.origin) return;

  // Skip non-GET requests
  if (request.method !== "GET") return;

  // Skip Next.js internals
  if (url.pathname.startsWith("/_next/webpack")) return;

  // Strategy: Cache First for static, Network First for pages
  if (
    url.pathname.startsWith("/_next/static") ||
    url.pathname.startsWith("/icons") ||
    url.pathname === "/manifest.json"
  ) {
    // Cache First
    event.respondWith(
      caches.match(request).then(cached => {
        if (cached) return cached;
        return fetch(request).then(response => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
          return response;
        });
      })
    );
  } else {
    // Network First with offline fallback
    event.respondWith(
      fetch(request)
        .then(response => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
          return response;
        })
        .catch(() => caches.match(request).then(cached => cached || caches.match("/")))
    );
  }
});

// ─── BACKGROUND SYNC ─────────────────────────────────────────────────────────

self.addEventListener("sync", (event) => {
  if (event.tag === "sync-data") {
    console.log("[SW] Background sync triggered");
    // Optional: sync to cloud when back online
  }
});

// ─── PUSH NOTIFICATIONS ───────────────────────────────────────────────────────

self.addEventListener("push", (event) => {
  const data = event.data?.json() || {};
  event.waitUntil(
    self.registration.showNotification("THE GAME", {
      body: data.message || "Time to execute.",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: "the-game",
      data: { url: "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow(event.notification.data?.url || "/"));
});
