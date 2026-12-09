/* 離線用 service worker：把 App 的頁面與程式存在手機，沒網路也打得開。
 * 資料（/api）不在這裡處理，由 App 自己存（登出時會清掉），避免不同帳號互相看到。 */
const VERSION = "v2";
const SHELL = "sl2-pages-" + VERSION;
const STATIC = "sl2-static-" + VERSION;
const PRECACHE = ["/offline.html", "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png", "/logo-mask.png"];
const MAX_STATIC = 250;
const NAV_TIMEOUT_MS = 4000;

self.addEventListener("install", (e) => {
  e.waitUntil(
    Promise.all([
      caches.open(STATIC).then((c) => c.addAll(PRECACHE)),
      // 登入頁（從主畫面圖示開啟的入口）：沒網路時靠它判斷已登入並直接進課表
      caches.open(SHELL).then((c) => c.add("/")).catch(() => undefined),
    ]).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("sl2-") && k !== SHELL && k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_STATIC; i++) await cache.delete(keys[i]);
}

async function cacheFirst(req) {
  const hit = await caches.match(req, { cacheName: STATIC });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    const cache = await caches.open(STATIC);
    await cache.put(req, res.clone());
    trim(cache);
  }
  return res;
}

// 頁面：網路優先（總是拿到最新版），網路不通或太慢就用手機裡的
async function navigate(req) {
  const cache = await caches.open(SHELL);
  const network = fetch(req).then((res) => {
    if (res.ok && !res.redirected) cache.put(req, res.clone());
    return res;
  });
  try {
    return await Promise.race([
      network,
      new Promise((_, reject) => setTimeout(() => reject(new Error("slow")), NAV_TIMEOUT_MS)),
    ]);
  } catch {
    const hit = (await cache.match(req)) || (await cache.match(req, { ignoreSearch: true }));
    if (hit) { network.catch(() => undefined); return hit; }
    // 手機裡沒有這一頁，但網路只是慢：再等等網路
    try { return await network; } catch { /* 真的沒網路 */ }
    return (await caches.match("/offline.html", { cacheName: STATIC })) || Response.error();
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // 資料與影片不經過這裡
  if (req.headers.get("RSC") || url.searchParams.has("_rsc")) return; // 沒網路時 Next 會自動改成整頁載入
  if (req.mode === "navigate") { e.respondWith(navigate(req)); return; }
  if (url.pathname.startsWith("/_next/static/") || PRECACHE.includes(url.pathname)) {
    e.respondWith(cacheFirst(req).catch(() => Response.error()));
  }
});

/* 推播：休息結束等提醒。點通知回到 App。 */
self.addEventListener("push", (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { title: "力量訓練紀錄", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(data.title || "力量訓練紀錄", {
    body: data.body || "",
    tag: data.tag || "general",
    renotify: true,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    vibrate: [300, 150, 300],
    data: { url: data.url || "/student" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/student";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) { if ("focus" in c) return c.focus(); }
      return self.clients.openWindow(url);
    }),
  );
});
