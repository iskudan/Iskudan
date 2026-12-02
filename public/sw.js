const V = "iskudan-v34";
const SHELL = ["./", "index.html", "manifest.webmanifest", "assets/css/app.css", "assets/icons/icon.svg", "assets/icons/icon-192.png", "xubin/index.html", "dadweyne/index.html", "assets/js/members.js", "assets/js/auth-ui.js", "assets/js/common.js", "assets/js/config.js", "assets/js/data.js", "assets/js/firebase.js", "assets/js/reports.js", "assets/js/open.js", "assets/js/pay-ui.js", "assets/js/theme.js"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(V).then((c) => Promise.allSettled(SHELL.map((u) => c.add(u)))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== V).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
// Network-first for same-origin files: always the newest version when online, cached copy only when offline.
// (Stale-while-revalidate could serve an old common.js next to a new admin.js, which breaks ES module loading.)
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.includes("/admin/")) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(V).then((x) => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || new Response("", { status: 504, statusText: "offline" }))));
});
