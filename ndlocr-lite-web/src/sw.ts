/**
 * Service Worker - ONNXモデルのキャッシュ管理
 */

const CACHE_NAME = 'ndlocr-lite-web-v1';
const MODEL_CACHE_NAME = 'ndlocr-lite-models-v1';

// モデルファイルのパターン
const MODEL_PATTERN = /\.(onnx|wasm)$/;

// 静的アセットのキャッシュ対象
const STATIC_ASSETS = [
  '/',
  '/index.html',
];

declare const self: ServiceWorkerGlobalScope;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key !== MODEL_CACHE_NAME)
          .map((key) => caches.delete(key))
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // モデルファイルはモデルキャッシュに保存
  if (MODEL_PATTERN.test(url.pathname)) {
    event.respondWith(
      caches.open(MODEL_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;

        const response = await fetch(event.request);
        if (response.ok) {
          cache.put(event.request, response.clone());
        }
        return response;
      })
    );
    return;
  }

  // その他のリクエストはネットワーク優先、フォールバックでキャッシュ
  event.respondWith(
    fetch(event.request).catch(() => {
      return caches.match(event.request).then((cached) => {
        return cached || new Response('Offline', { status: 503 });
      });
    })
  );
});
