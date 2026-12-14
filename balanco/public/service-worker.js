/* Service Worker do Balanço: cache do "app shell" para funcionar offline.
 *
 * Estratégia:
 *  - Instalação: guarda index.html, manifest e ícones, e lê o index.html para
 *    descobrir os arquivos JS/CSS gerados pelo build (nomes com hash) e guardá-los também.
 *  - Navegação (abrir o app): tenta a rede primeiro (para pegar versões novas);
 *    sem rede, usa o index.html guardado.
 *  - Demais arquivos do próprio site: cache primeiro; se não tiver, busca na rede e guarda.
 *  - Os dados do usuário NÃO passam por aqui: ficam no IndexedDB do aparelho.
 */
const VERSION = 'v1';
const CACHE = `balanco-${VERSION}`;
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

async function precache() {
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL);
  try {
    const res = await fetch('./index.html', { cache: 'no-store' });
    const html = await res.text();
    const assets = new Set();
    const re = /(?:src|href)="([^"]+)"/g;
    let m;
    while ((m = re.exec(html))) {
      const url = m[1];
      if (/^(https?:)?\/\//.test(url) || url.startsWith('data:')) continue;
      if (/\.(js|css|svg|png|woff2?|json)$/.test(url)) assets.add(url);
    }
    await cache.addAll([...assets]);
  } catch (err) {
    // Sem rede durante a instalação: os arquivos serão guardados no próximo uso.
    console.warn('[SW] Pré-cache parcial:', err);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('balanco-') && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const fresh = await fetch(req);
          if (fresh.ok) cache.put('./index.html', fresh.clone());
          return fresh;
        } catch {
          return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req, { ignoreSearch: url.pathname.endsWith('manifest.json') });
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok && res.type === 'basic') cache.put(req, res.clone());
        return res;
      } catch {
        return Response.error();
      }
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
