/* URBAN — service worker aplikasi (PWA) + notifikasi push (FCM).
 * Cache:
 *  - Halaman (navigasi): jaringan dulu (selalu versi terbaru); bila server tidak menjawab dalam 3,5 dtk → salinan terakhir.
 *  - /assets/* (nama ber-hash, tidak pernah berubah): cache dulu → aplikasi terbuka cepat walau hosting lambat.
 *  - Gambar/ikon/font: tampilkan salinan, perbarui di belakang.
 *  - Data (Firestore, Storage, API) TIDAK pernah di-cache — angka selalu langsung dari server.
 */
const VERSI = "urban-pwa-v1";
const CACHE_HALAMAN = `${VERSI}-halaman`;
const CACHE_ASET = `${VERSI}-aset`;
const MAKS_ASET = 160;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith("urban-pwa-") && !k.startsWith(VERSI)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
);

const scope = () => new URL(self.registration.scope);

async function pangkas(cache) {
  const ks = await cache.keys();
  for (let i = 0; i < ks.length - MAKS_ASET; i++) await cache.delete(ks[i]);
}

async function halaman(req) {
  const cache = await caches.open(CACHE_HALAMAN);
  const kunci = scope().href; // satu salinan index.html (hosting me-rewrite semua rute ke index.html)
  const jaringan = fetch(req)
    .then((res) => {
      if (res && res.ok && res.type === "basic") cache.put(kunci, res.clone());
      return res;
    })
    .catch(() => null);
  const batas = new Promise((r) => setTimeout(() => r("habis"), 3500));
  const hasil = await Promise.race([jaringan, batas]);
  if (hasil && hasil !== "habis") return hasil;
  const salinan = await cache.match(kunci);
  if (salinan) return salinan;
  const akhir = await jaringan;
  return akhir || new Response("Tidak ada koneksi", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

async function asetTetap(req) {
  const cache = await caches.open(CACHE_ASET);
  const ada = await cache.match(req);
  if (ada) return ada;
  const res = await fetch(req);
  if (res && res.ok && res.type === "basic") {
    await cache.put(req, res.clone());
    pangkas(cache);
  }
  return res;
}

async function asetSegar(req) {
  const cache = await caches.open(CACHE_ASET);
  const ada = await cache.match(req);
  const baru = fetch(req)
    .then((res) => {
      if (res && res.ok && res.type === "basic") cache.put(req, res.clone());
      return res;
    })
    .catch(() => ada);
  return ada || baru;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Firestore, Storage, Google Fonts, dll. → langsung jaringan
  const base = scope().pathname;
  if (!url.pathname.startsWith(base)) return;
  const jalur = url.pathname.slice(base.length);
  if (jalur.startsWith("__/") || /version\.json$|push-sw\.js$|manifest\.webmanifest$/.test(jalur)) return;
  if (req.mode === "navigate") return e.respondWith(halaman(req));
  if (jalur.startsWith("assets/")) return e.respondWith(asetTetap(req));
  if (/\.(png|jpe?g|webp|svg|gif|ico|woff2?)$/i.test(jalur)) return e.respondWith(asetSegar(req));
});

self.addEventListener("push", (e) => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch (_) { p = {}; }
  const d = p.data || p || {};
  const judul = d.judul || (p.notification && p.notification.title) || "URBAN";
  const isi = d.isi || (p.notification && p.notification.body) || "";
  const base = self.registration.scope;
  e.waitUntil(
    self.registration.showNotification(judul, {
      body: isi,
      tag: d.tag || undefined,
      renotify: !!d.tag,
      icon: base + "icon-192.png",
      badge: base + "badge-96.png",
      vibrate: [200, 100, 200],
      requireInteraction: true,
      data: { link: d.link || base },
    })
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const link = (e.notification.data && e.notification.data.link) || self.registration.scope;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.startsWith(self.registration.scope) && "focus" in c) return c.focus();
      }
      return self.clients.openWindow(link);
    })
  );
});
