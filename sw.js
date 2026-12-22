/* Service worker de Mi Música:
   - la app abre sin internet y las carátulas se guardan al verlas;
   - /stream/<canción> transmite el MP3 desde Drive mientras llega (con saltos de posición),
     o lo sirve desde las descargas del teléfono si ya está guardado. */
const V = 'mimusica-v5';
const SHELL = ['./', 'index.html', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'logo-marca.svg', 'favicon-32.png', 'apple-touch-icon.png'];
const COVERS = 'mimusica-covers';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== COVERS).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

/* ---- IndexedDB compartida con la app ---- */
let dbp;
const db = () => dbp || (dbp = new Promise((res, rej) => {
  const r = indexedDB.open('mi-musica', 2);
  r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs'); if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); };
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; res(r.result); };
  r.onerror = () => { dbp = null; rej(r.error); };
}));
const dbq = () => Promise.race([db(), new Promise((_, rej) => setTimeout(() => rej(new Error('idb ocupada')), 3000))]);
const dget = (store, k) => dbq().then(d => new Promise((res, rej) => { const q = d.transaction(store).objectStore(store).get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }));
const dput = (store, k, v) => dbq().then(d => new Promise((res, rej) => { const t = d.transaction(store, 'readwrite'); t.objectStore(store).put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }));

/* ---- sesión: el service worker también renueva el token si hace falta ---- */
let AUTH = null, refreshing = null;
self.addEventListener('message', e => { if (e.data && 'auth' in e.data) AUTH = e.data.auth; });
async function token(force) {
  if (!AUTH || force) AUTH = await dget('kv', 'auth').catch(() => null) || AUTH;
  if (!AUTH) return null;
  if (AUTH.a === 'demo') return 'demo';
  if (!force && AUTH.a && AUTH.exp > Date.now() + 30000) return AUTH.a;
  if (!AUTH.r) return AUTH.exp > Date.now() ? AUTH.a : null;
  if (!refreshing) refreshing = (async () => {
    const cfg = await dget('kv', 'cfg');
    const r = await fetch(cfg.tokenUrl || 'https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.secret, grant_type: 'refresh_token', refresh_token: AUTH.r }) });
    if (!r.ok) throw new Error('token ' + r.status);
    const j = await r.json();
    AUTH = { a: j.access_token, exp: Date.now() + (Number(j.expires_in || 3600) - 60) * 1000, r: j.refresh_token || AUTH.r };
    await dput('kv', 'auth', AUTH).catch(() => {});
    (await self.clients.matchAll()).forEach(c => c.postMessage({ auth: AUTH }));
    return AUTH.a;
  })().finally(() => { refreshing = null; });
  return refreshing;
}

/* ---- transmisión ---- */
function parseRange(h) { const m = /bytes=(\d*)-(\d*)/.exec(h || ''); if (!m || (m[1] === '' && m[2] === '')) return null; return [m[1] === '' ? null : +m[1], m[2] === '' ? null : +m[2]]; }
function fromBlob(b, rg, type) {
  const size = b.size, hd = { 'Content-Type': type || b.type || 'audio/mpeg', 'Accept-Ranges': 'bytes' };
  if (!rg) return new Response(b, { status: 200, headers: { ...hd, 'Content-Length': String(size) } });
  let [s, e] = rg; if (s == null) { s = Math.max(0, size - e); e = size - 1; } if (e == null || e >= size) e = size - 1;
  if (s >= size) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(b.slice(s, e + 1), { status: 206, headers: { ...hd, 'Content-Length': String(e - s + 1), 'Content-Range': `bytes ${s}-${e}/${size}` } });
}
async function stream(req, u) {
  const k = decodeURIComponent(u.pathname.split('/stream/')[1] || '');
  const id = u.searchParams.get('id'), sz = +u.searchParams.get('sz') || 0, type = u.searchParams.get('mt') || 'audio/mpeg';
  const rg = parseRange(req.headers.get('range'));
  const saved = await dget('blobs', k).catch(() => null);
  if (saved) return fromBlob(saved, rg, type);
  const cfg = await dget('kv', 'cfg').catch(() => null) || {};
  const url = (cfg.apiBase || 'https://www.googleapis.com/drive/v3') + '/files/' + encodeURIComponent(id) + '?alt=media';
  const get = async force => {
    const t = await token(force); if (!t) return new Response('', { status: 401 });
    const hd = { Authorization: 'Bearer ' + t };
    if (rg) hd.Range = 'bytes=' + (rg[0] == null ? '-' + rg[1] : rg[0] + '-' + (rg[1] == null ? '' : rg[1]));
    return fetch(url, { headers: hd });
  };
  let r = await get(false);
  if (r.status === 401) r = await get(true);
  if (!r.ok) return new Response('', { status: r.status });
  // Encabezados propios: Google no siempre deja leer Content-Range desde el navegador.
  const hd = new Headers({ 'Content-Type': type, 'Accept-Ranges': 'bytes' });
  const cr = r.headers.get('content-range'), cl = r.headers.get('content-length');
  if (r.status === 206) {
    let s = rg && rg[0] != null ? rg[0] : 0, e = rg && rg[1] != null ? rg[1] : sz - 1, total = sz || '*';
    const m = /bytes (\d+)-(\d+)\/(\d+|\*)/.exec(cr || '');
    if (m) { s = +m[1]; e = +m[2]; total = m[3]; } else if (sz) e = Math.min(e, sz - 1);
    hd.set('Content-Range', `bytes ${s}-${e}/${total}`); hd.set('Content-Length', String(e - s + 1));
  } else if (cl || sz) hd.set('Content-Length', cl || String(sz));
  return new Response(r.body, { status: r.status, headers: hd });
}

const OFFLINE = `<!DOCTYPE html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mi Música</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#121212;color:#fff;font:16px -apple-system,system-ui,sans-serif;text-align:center"><div><h2>Sin conexión</h2><p style="color:#b3b3b3">No se pudo abrir Mi Música. Revisa tu internet.</p><button onclick="location.reload()" style="margin-top:12px;padding:12px 28px;border:0;border-radius:24px;background:#1ed760;font-weight:700;font-size:16px">Reintentar</button></div></body></html>`;
const after = (ms, v) => new Promise(r => setTimeout(() => r(v), ms));
async function shell(e) {
  const req = e.request, nav = req.mode === 'navigate';
  const c = await caches.open(V);
  const key = nav ? 'index.html' : req;
  const net = fetch(req).then(r => { if (r.ok && r.type === 'basic' && !r.redirected) c.put(key, r.clone()); return r; });
  e.waitUntil(net.catch(() => {}));
  const hit = await c.match(key, { ignoreSearch: true }) || (nav ? await c.match('./') : null);
  const fast = await Promise.race([net.catch(() => null), after(hit ? 2500 : 15000, null)]);
  if (fast) return fast;
  if (hit) return hit;
  return nav ? new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }) : Response.error();
}

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Nunca interceptar Google (API de Drive, OAuth): van directo a la red.
  if (u.hostname.endsWith('googleapis.com') || u.hostname.endsWith('google.com')) return;
  if (u.origin === location.origin && u.pathname.includes('/stream/')) {
    e.respondWith(stream(e.request, u).catch(() => new Response('', { status: 503 })));
    return;
  }
  if (u.hostname === 'i.ytimg.com') {
    e.respondWith(caches.open(COVERS).then(async c => {
      const hit = await c.match(e.request);
      const net = fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  if (u.origin !== location.origin || u.pathname.startsWith('/mock/')) return;
  // App: red primero, pero si tarda más de 2.5 s (señal débil) se abre la copia guardada;
  // la versión nueva se guarda en segundo plano para la próxima vez.
  e.respondWith(shell(e));
});
