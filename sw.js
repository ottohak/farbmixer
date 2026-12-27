// Farbmixer Service Worker — v5
// Konservativer, auf iOS bewährter Transport: CACHE-FIRST wie v1-v3.
// Updates: Der neue SW installiert sich im Hintergrund und baut beim Install
// bereits den Cache mit den NEUEN Dateien (addAll). Die App erkennt die neue
// Version (Versionscheck in app.js) und bietet "Neu laden" an — ein Tipp genügt.
const CACHE = "farbmixer-v11";
const APP_VERSION = "11";
const ASSETS = [
  "./", "./index.html", "./manifest.webmanifest",
  "./css/style.css", "./js/engine_data.js", "./js/engine.js", "./js/palettes.js", "./js/app.js",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/maskable-512.png", "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) =>
      hit || fetch(e.request).then((resp) => {
        const copy = resp.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return resp;
      })
    )
  );
});

// Nachrichten von der App: Update-Freigabe
self.addEventListener("message", (e) => {
  if (e.data === "skip") {
    self.skipWaiting();
  }
});
