// Ayers Household service worker: caches the app shell so it opens fast.
// Data always comes live from the server and is never cached here.
const V = "115";
const CACHE = "hh-shell-v" + V;
// Files the page loads with ?v=<version> never change under that address, so they're served
// straight from this cache (no network round trip each time the app opens).
const VERSIONED = ["styles.css", "config.js", "app.js", "modules.js", "scan.js", "hockey.js", "shopping.js", "vehicles.js", "tasks.js", "financial.js", "pets.js", "work.js", "inventory.js", "home.js", "drinks.js", "insurance.js", "gifts.js", "collectibles.js", "vendor/qrcode.js", "electrical.js"];
const SHELL = ["./", "index.html", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png", "icons/apple-touch-icon.png"]
  .concat(VERSIONED.map(f => f + "?v=" + V));

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && !/^hh-files-/.test(k)).map(k => caches.delete(k))))   // photos kept on the device stay
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  const url = new URL(req.url);
  // Only same-origin GETs (the app shell). API calls and Google sign-in pass straight through.
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith("version.json")) return;
  const save = res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; };
  if (url.searchParams.has("v")) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(save)));
    return;
  }
  // The page itself: fresh from the network, but if that's slow (over 3 s) the saved copy opens instead.
  const cached = () => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match("index.html"));
  e.respondWith(new Promise(resolve => {
    let done = false;
    const timer = setTimeout(() => cached().then(r => { if (r && !done) { done = true; resolve(r); } }), 3000);
    fetch(req, { cache: "no-cache" }).then(save)
      .then(res => { clearTimeout(timer); if (!done) { done = true; resolve(res); } })
      .catch(() => { clearTimeout(timer); cached().then(r => { if (!done) { done = true; resolve(r || Response.error()); } }); });
  }));
});
