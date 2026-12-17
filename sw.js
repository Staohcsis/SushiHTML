// ★重要：アプリを更新した時は、vXXの部分を修正する。
const CACHE_NAME = 'sushi-log-v105';

const urlsToCache = [
    './',
    './index.html',
    './style.css',
    './script.js',
    './manifest.json',
    './update-history.js',
    './chart.umd.min.js',
    './image/dish.png',
    './image/Logo.png'
];

// 1. インストール処理
self.addEventListener('install', (event) => {
    // ⚠️ self.skipWaiting(); はここから削除します（画面からの合図で実行するため）
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(urlsToCache);
        })
    );
});

// 2. アクティベート処理（古いキャッシュの確実な削除）
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames.map((cacheName) => {
                    if (cacheName !== CACHE_NAME) {
                        return caches.delete(cacheName);
                    }
                })
            );
        })
    );
    self.clients.claim();
});

// 3. 画面側(script.js)からの「待機をスキップして！」という合図を受信する
self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

// 4. フェッチ処理（iOSの強力なキャッシュ対策）
self.addEventListener('fetch', (event) => {
    if (event.request.method !== 'GET') return;

    const requestUrl = new URL(event.request.url);
    const isLocalDevelopment =
        requestUrl.hostname === 'localhost' ||
        requestUrl.hostname === '127.0.0.1';

    if (isLocalDevelopment) {
        event.respondWith(
            fetch(event.request).catch(async () => {
                const cached = await caches.match(event.request);
                return cached || Response.error();
            })
        );
        return;
    }

    event.respondWith(
        fetch(event.request)
            .then(async response => {
                if (response.ok) {
                    const cache = await caches.open(CACHE_NAME);
                    cache.put(event.request, response.clone());
                }
                return response;
            })
            .catch(async () => {
                const cached = await caches.match(event.request);
                return cached || Response.error();
            })
    );
});