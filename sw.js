// Farbmixer Service Worker
// Strategie: App-Shell (HTML/JS/CSS/Manifest) NETWORK-FIRST mit Cache-Fallback (Offline),
// statische Bilder CACHE-FIRST. So sehen Updates sofort — kein Generations-Rückstand.
const CACHE = "farbmixer-v4";
const APP_VERSION = "4";
const ASSETS = [
  "./", "./index.html", "./manifest.webmanifest",
  "./css/style.css", "./js/engine_data.js", "./js/engine.js", "./js/palettes.js", "./js/app.js",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/maskable-512.png", "./icons/apple-touch-icon.png",
];
const SHELL = ASSETS.filter((a) => !a.includes("/icons/"));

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
  const url = new URL(e.request.url);
  const isIcon = url.pathname.includes("/icons/");
  if (isIcon) {
    // Bilder: cache-first (aendern sich nie)
    e.respondWith(
      caches.match(e.request, { ignoreSearch: true }).then((hit) =>
        hit || fetch(e.request).then((resp) => {
          const copy = resp.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
          return resp;
        })
      )
    );
    return;
  }
  // App-Shell: erst Netz (ohne HTTP-Cache, damit Updates sofort ankommen), bei Ausfall Cache (Offline)
  e.respondWith(
    fetch(e.request, { cache: "no-store" }).then((resp) => {
      const copy = resp.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return resp;
    }).catch(() =>
      caches.match(e.request, { ignoreSearch: true }).then((hit) =>
        hit || caches.match("./index.html")
      )
    )
  );
});

// Nachrichten von der App: Versionsabfrage + Update-Freigabe
self.addEventListener("message", (e) => {
  if (e.data === "getVersion") {
    e.source.postMessage({ type: "version", version: APP_VERSION });
  }
  if (e.data === "skip") {
    self.skipWaiting();
  }
});
