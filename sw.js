/* The One — app shell cache + always-fresh data */
const CACHE = "the-one-v19";
const SHELL = ["./", "./index.html", "./styles.css?v=8", "./app.js?v=7", "./preview.html", "./preview.css?v=11", "./preview.js?v=12", "./replay.html", "./replay.css?v=1", "./replays.js?v=1", "./icons/horse-sprite.png?v=1", "./manifest.webmanifest", "./icons/icon-192.png?v=3", "./icons/icon-512.png?v=3"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
  ).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  if (e.request.method !== "GET") return;
  const busted = url.pathname + "?sw=" + Date.now();
  e.respondWith(
    fetch(busted, { cache: "no-store" })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request).then((hit) => hit || caches.match("./index.html")))
  );
});
