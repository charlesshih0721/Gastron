// FoodOrder Service Worker - GitHub Pages 專案路徑 /Gastron/
const CACHE_NAME = "foodorder-cache-v3";
const APP_BASE = new URL("./", self.location.href);
const STATIC_CDN_HOSTS = ["cdn.tailwindcss.com", "fonts.googleapis.com", "fonts.gstatic.com"];
const INDEX_URL = new URL("index.html", APP_BASE).href;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);

    // 首頁快取失敗不阻止 Service Worker 安裝。
    try {
      await cache.add(new Request(INDEX_URL, { cache: "reload" }));
    } catch (error) {
      console.warn("[FoodOrder SW] 首頁快取失敗：", error);
    }

    const optionalFiles = [
      new URL("manifest.json", APP_BASE).href,
      new URL("icons/icon-192.png", APP_BASE).href,
      new URL("icons/icon-512.png", APP_BASE).href,
      new URL("icons/icon-maskable-192.png", APP_BASE).href,
      new URL("icons/icon-maskable-512.png", APP_BASE).href,
      new URL("icons/apple-touch-icon.png", APP_BASE).href,
      new URL("icons/favicon-32.png", APP_BASE).href
    ];

    await Promise.all(optionalFiles.map(async (url) => {
      try {
        const response = await fetch(url);
        if (response.ok) await cache.put(url, response);
      } catch (error) {
        console.warn("[FoodOrder SW] 選用檔案快取略過：", url, error);
      }
    }));

    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith("foodorder-cache-") && key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // 只快取樣式與字型 CDN（離線時畫面才不會跑版）；
  // 其他外部資源（Google 登入、Firebase、地圖等）一律不攔截。
  if (url.origin !== self.location.origin) {
    if (STATIC_CDN_HOSTS.includes(url.hostname)) {
      event.respondWith((async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);
        const network = fetch(request).then((res) => {
          if (res && (res.ok || res.type === "opaque")) cache.put(request, res.clone());
          return res;
        }).catch(() => cached);
        return cached || network;
      })());
    }
    return;
  }

  // GitHub Pages 沒有 Flask API；API 請求交給瀏覽器正常處理。
  if (url.pathname.includes("/api/")) return;

  // 網頁導覽：網路優先，失敗時回傳快取首頁。
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(INDEX_URL, response.clone());
        }
        return response;
      } catch (error) {
        const cachedHome = await caches.match(INDEX_URL);
        if (cachedHome) return cachedHome;

        return new Response(
          "目前無法連線，請確認網路後重新整理美味快點。",
          {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" }
          }
        );
      }
    })());
    return;
  }

  // 同網域靜態檔案：網路優先，失敗時使用快取。
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response && response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await caches.match(request);
      if (cached) return cached;
      return Response.error();
    }
  })());
});
