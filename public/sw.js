// s1 Pro Max service worker
// - アプリ本体（同一オリジン）: ネットワーク優先、失敗時はキャッシュ（オフラインでも起動）
// - モデル（huggingface.co）: アプリがダウンロードして保存した MODEL_CACHE から返す
// - 推論ライブラリ（cdn.jsdelivr.net）: 一度取得したらキャッシュ優先

const SHELL = "s1pm-shell-v1";
const CDN = "s1pm-cdn-v1";
const MODEL_CACHE = "transformers-cache";
const SHELL_URLS = ["/", "/index.html", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-maskable-512.png", "/logo.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await Promise.all(SHELL_URLS.map((u) => c.add(u).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("s1pm-shell-") && key !== SHELL) await caches.delete(key);
      if (key.startsWith("s1pm-cdn-") && key !== CDN) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    e.respondWith(networkFirst(req));
  } else if (url.hostname === "cdn.jsdelivr.net") {
    e.respondWith(cacheFirst(req, CDN));
  } else if (url.hostname === "huggingface.co") {
    e.respondWith(modelFromCache(req));
  }
});

async function networkFirst(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === "navigate") {
      const page = (await cache.match("/index.html")) || (await cache.match("/"));
      if (page) return page;
    }
    return Response.error();
  }
}

async function cacheFirst(req, name) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) (await caches.open(name)).put(req, res.clone());
  return res;
}

async function modelFromCache(req) {
  const cache = await caches.open(MODEL_CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  return fetch(req);
}
