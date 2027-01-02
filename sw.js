// Keeps a saved copy of the page so it opens without a signal.
// The newest page is always tried first. Weather, alerts, drive times and keys are never saved.
const C = 'shape-chatham-v1', HOME = new URL('./', self.registration.scope).href, TIME = HOME + '__saved';
const save = async r => {
  const c = await caches.open(C);
  await c.put(HOME, r);
  await c.put(TIME, new Response(new Date().toISOString()));
};
const fresh = async () => {
  const r = await fetch(HOME, { cache: 'no-cache', redirect: 'manual' });
  if (r.type === 'opaqueredirect') return r; // the site has moved to a new address
  if (!r.ok || !/text\/html/.test(r.headers.get('content-type') || '')) throw 0;
  return r;
};
const saved = async () => {
  const c = await caches.open(C), p = await c.match(HOME), t = await c.match(TIME);
  if (!p) return null;
  const html = (await p.text()).replace('<html lang="en">', `<html lang="en" data-saved="${t ? await t.text() : ''}">`);
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
};
self.addEventListener('install', e => e.waitUntil((async () => {
  const r = await fresh();
  if (r.type === 'opaqueredirect') throw 0;
  await save(r);
  await (await caches.open(C)).addAll(['icon-180.png', 'icon-192.png', 'manifest.webmanifest']);
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('shape-chatham-') && k !== C) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET') return;
  if (q.mode === 'navigate' && (u.origin + u.pathname === HOME || u.origin + u.pathname === HOME + 'index.html')) {
    const net = fresh().then(r => { e.waitUntil(r.type === 'opaqueredirect' ? self.registration.unregister() : save(r.clone())); return r; });
    e.waitUntil(net.catch(() => {}));
    e.respondWith((async () => {
      const slow = new Promise(z => setTimeout(z, 6000, null));
      try { const r = await Promise.race([net, slow]); if (r) return r; } catch { /* no connection */ }
      return (await saved()) || net;
    })());
    return;
  }
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname) || (u.href.startsWith(HOME) && /\/(icon-\d+\.png|manifest\.webmanifest)$/.test(u.pathname))) {
    e.respondWith((async () => {
      const c = await caches.open(C), hit = await c.match(q);
      const net = fetch(q).then(r => { if (r.ok || r.type === 'opaque') e.waitUntil(c.put(q, r.clone())); return r; });
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net;
    })());
  }
});
