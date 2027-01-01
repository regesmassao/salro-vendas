/* Salro Vendas — service worker: network-first, offline fallback.
   F-001 (2026-12-25): app.js saiu do shell público — o código pago vem do
   Worker (/codigo/vendas) e fica só no cache local do loader. Este SW
   NUNCA cacheia resposta de /codigo/ nem qualquer cross-origin: só GET
   same-origin entra no cache. */
const CACHE = 'salro-vendas-v1-5-14'; /* isotipo oficial do rodapé (2026-12-31) */ /* quadradinhos copiar/colar por campo sobre OJO v1.5.8 (2026-12-31) */
const SHELL = [
  '/salro-vendas/',
  '/salro-vendas/index.html',
  '/salro-vendas/loader.js',
  '/salro-vendas/gate.js',
  '/salro-vendas/aviso-atualizacao.js',
  '/salro-vendas/styles.css',
  '/salro-vendas/manifest.webmanifest',
  '/salro-vendas/icon.svg',
  '/salro-vendas/icon-180.png',
  '/salro-vendas/icon-192.png',
  '/salro-vendas/icon-512.png',
  '/salro-vendas/icon-512-maskable.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  /* Cross-origin (API/código pago): rede direto, sem tocar no cache. */
  /* versao.json nunca entra no cache: é ele que avisa da versão nova. */
  if (new URL(req.url).pathname.endsWith('/versao.json')) return;
  if (new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {/* rede/resposta falhou: segue com o que já está na tela */});
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('/salro-vendas/index.html')))
  );
});
