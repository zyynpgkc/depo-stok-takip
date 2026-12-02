// SERVICE WORKER: uygulamanın sayfalarını ve dosyalarını telefona kaydeder,
// internet yokken de açılabilmesini sağlar.
//
// - Kurulumda tüm sayfalar ve bu sayfaların kullandığı JavaScript/CSS dosyaları önbelleğe alınır.
// - Sayfa istekleri: önce internet, yoksa önbellek.
// - /_next/static dosyaları: önce önbellek (bu dosyaların adı içeriğe göre değiştiği için güvenli).
// - Supabase (veritabanı) isteklerine DOKUNULMAZ; veri önbelleği uygulamanın kendisindedir (lib/offline.ts).

const VERSION = "depo-v2"; // kod her güncellendiğinde artırılır: telefon tüm sayfaları yeniden kaydeder
const PAGES = ["/", "/login", "/giris", "/cikis", "/transfer", "/sorgu", "/sayim", "/yonetim"];
const EXTRA = ["/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/apple-touch-icon.png"];

async function precache() {
  const cache = await caches.open(VERSION);
  const assets = new Set();

  for (const page of PAGES) {
    try {
      const res = await fetch(page, { cache: "no-store" });
      if (!res.ok) continue;
      const html = await res.clone().text();
      await cache.put(page, res);
      // sayfanın kullandığı JS/CSS dosyalarını bul
      for (const match of html.matchAll(/\/_next\/static\/[^"'\s)\\]+/g)) {
        assets.add(match[0]);
      }
    } catch (e) {
      // bir sayfa alınamazsa diğerlerine devam
    }
  }

  for (const url of [...assets, ...EXTRA]) {
    try {
      const res = await fetch(url);
      if (res.ok) await cache.put(url, res);
    } catch (e) {
      // yoksay
    }
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase vb. dış istekler

  // Next.js'in sayfa içi veri istekleri (RSC): internet yoksa hata döner,
  // Next.js de tam sayfa yüklemeye geçer ve aşağıdaki önbellekten sayfa gelir.
  if (req.headers.get("RSC") || url.searchParams.has("_rsc")) return;

  // Sayfa açma: önce internet, yoksa önbellek
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(url.pathname, copy));
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(VERSION);
          return (
            (await cache.match(url.pathname)) ||
            (await cache.match("/")) ||
            new Response("Çevrimdışısınız ve bu sayfa henüz telefona kaydedilmemiş.", {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" },
            })
          );
        })
    );
    return;
  }

  // Statik dosyalar: önce önbellek, yoksa internet (ve kaydet)
  if (url.pathname.startsWith("/_next/static/") || EXTRA.includes(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          })
      )
    );
  }
});
