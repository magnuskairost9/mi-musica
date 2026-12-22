'use strict';
/* Mi Música — reproductor PWA conectado a Google Drive (solo lectura).
   Sin servidor propio: todo corre en el teléfono. Las canciones descargadas
   se guardan en IndexedDB para oírlas sin internet. */

const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const AUDIO_RE = /\.(mp3|m4a|flac|ogg|opus|wav|aac)$/i;
const FOLDER_MIME = 'application/vnd.google-apps.folder';

/* ---------- utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k];
    if (k === 'class') e.className = v;
    else if (k === 'on') for (const ev in v) e.addEventListener(ev, v[ev]);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(c)); }
  return e;
}
const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(k => k != null && k !== false).map(k => k.nodeType ? k : document.createTextNode(k)));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('LS', e); } },
  del(k) { localStorage.removeItem(k); },
};
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
const norm = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fmt = sec => { if (!isFinite(sec) || sec < 0) sec = 0; const m = Math.floor(sec / 60), s = Math.floor(sec % 60); return m + ':' + String(s).padStart(2, '0'); };
const hash = s => { let x = 0; for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) >>> 0; return x; };
const grad = hue => `linear-gradient(135deg,hsl(${hue} 60% 42%),hsl(${(hue + 30) % 360} 55% 24%))`;
const mb = n => (n / 1048576).toFixed(n > 1.05e8 ? 0 : 1) + ' MB';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const ICONS = {
  home: 'M12 3 3 10.5V21h6v-6h6v6h6V10.5z',
  search: 'M10.5 3a7.5 7.5 0 0 1 5.9 12.1l4.3 4.3-1.4 1.4-4.3-4.3A7.5 7.5 0 1 1 10.5 3zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z',
  lib: 'M4 4h2v16H4zm5 0h2v16H9zm5.2.6 1.9-.5 3.9 15.4-1.9.5z',
  dl: 'M11 3h2v9.2l3.3-3.3 1.4 1.4L12 16l-5.7-5.7 1.4-1.4L11 12.2zM5 18h14v2H5z',
  play: 'M7 4.5v15l13-7.5z',
  pause: 'M6 4h4v16H6zm8 0h4v16h-4z',
  next: 'M6 5l10 7-10 7zm11 0h2v14h-2z',
  prev: 'M18 5 8 12l10 7zM5 5h2v14H5z',
  shuffle: 'M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z',
  repeat: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z',
  repeat1: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zm-4-2V9h-1l-2 1v1h1.5v4H13z',
  heart: 'M16.5 3A5.5 5.5 0 0 0 12 5.3 5.5 5.5 0 0 0 7.5 3 5.5 5.5 0 0 0 2 8.5c0 3.8 3.4 6.9 8.6 11.5l1.4 1.3 1.4-1.3C18.6 15.4 22 12.3 22 8.5A5.5 5.5 0 0 0 16.5 3zm-4.4 15.6-.1.1-.1-.1C7.1 14.2 4 11.4 4 8.5 4 6.6 5.6 5 7.5 5c1.5 0 3 1 3.6 2.4h1.9C13.5 6 15 5 16.5 5 18.4 5 20 6.6 20 8.5c0 2.9-3.1 5.7-7.9 10.1z',
  heartf: 'M12 21.35 10.55 20C5.4 15.4 2 12.3 2 8.5A5.5 5.5 0 0 1 7.5 3c1.74 0 3.41.81 4.5 2.09A6 6 0 0 1 16.5 3 5.5 5.5 0 0 1 22 8.5c0 3.8-3.4 6.9-8.55 11.54z',
  more: 'M5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  back: 'M15.5 4 8 12l7.5 8 1.5-1.5L11 12l6-6.5z',
  down: 'M4 8l8 8 8-8-1.5-1.5L12 13 5.5 6.5z',
  plus: 'M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z',
  queue: 'M15 6H3v2h12V6zm0 4H3v2h12v-2zM3 16h8v-2H3v2zM17 6v8.18c-.31-.11-.65-.18-1-.18-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3V8h3V6h-5z',
  check: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-2 15-5-5 1.4-1.4L10 14.2l7.6-7.6L19 8z',
  x: 'M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z',
  moon: 'M12.3 3a9 9 0 1 0 8.7 11.5A7.5 7.5 0 0 1 12.3 3z',
  gear: 'M19.4 13a7.8 7.8 0 0 0 0-2l2.1-1.6-2-3.4-2.5 1a7.4 7.4 0 0 0-1.7-1L14.9 3h-4l-.4 3a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.4L6.6 11a7.8 7.8 0 0 0 0 2l-2.1 1.6 2 3.4 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 3h4l.4-3a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.4zM12.9 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z',
  folder: 'M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8z',
  trash: 'M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6zM19 4h-3.5l-1-1h-5l-1 1H5v2h14z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-3.3 0-8 1.7-8 5v1h16v-1c0-3.3-4.7-5-8-5z',
  note: 'M12 3v10.55A4 4 0 1 0 14 17V7h4V3z',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 5v5.4l4 2.4-.8 1.3L11 13V7z',
  speed: 'M20.4 8.3A10 10 0 0 0 4 9.6L2.5 8.3l-1 1.5L4 12a10 10 0 1 0 16.4-3.7zM12 20a8 8 0 0 1-8-8l.1-1.2 6.4 5.3a2 2 0 1 0 1.3-1.5L5.6 8.2A8 8 0 1 1 12 20z',
};
const ic = n => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', ICONS[n]); s.append(p); return s; };
const spinBtn = (cls = '') => h('button', { class: 'ib spin ' + cls, 'aria-label': 'Cargando', on: { click: e => { e.stopPropagation(); toggle(); } } }, h('i'));
const ib = (n, fn, cls = '', label = '') => h('button', { class: 'ib ' + cls, on: { click: e => { e.stopPropagation(); fn(e); } }, 'aria-label': label || n }, ic(n));

/* ---------- almacenamiento ---------- */
// 'blobs': canciones descargadas · 'kv': configuración y sesión (las lee también el service worker).
const idb = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('mi-musica', 2);
    r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs'); if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); p = null; }; res(r.result); };
    r.onerror = () => { p = null; rej(r.error); };
    // Otra ventana con la versión anterior abierta impide actualizar la base: avisar en vez de quedarse en negro.
    r.onblocked = () => toast('Cierra las otras ventanas de Mi Música (o reinicia la app) para terminar de actualizar', null, 8000);
  }));
  // Nunca esperar más de 3 s a la base de datos: la app abre aunque esté bloqueada.
  const ready = () => Promise.race([open(), sleep(3000).then(() => { throw new Error('base de datos ocupada'); })]);
  const tx = async (mode, fn, store = 'blobs') => { const db = await ready(); return new Promise((res, rej) => { const t = db.transaction(store, mode); const rq = fn(t.objectStore(store)); t.oncomplete = () => res(rq && rq.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
  return {
    get: k => tx('readonly', s => s.get(k)), put: (k, v) => tx('readwrite', s => s.put(v, k)), del: k => tx('readwrite', s => s.delete(k)), keys: () => tx('readonly', s => s.getAllKeys()), clear: () => tx('readwrite', s => s.clear()),
    kget: k => tx('readonly', s => s.get(k), 'kv'), kput: (k, v) => tx('readwrite', s => s.put(v, k), 'kv'), kdel: k => tx('readwrite', s => s.delete(k), 'kv'),
  };
})();

const ST = {
  cfg: LS.get('cfg', {}),
  fav: new Set(LS.get('fav', [])),
  pls: LS.get('pls', []),
  rec: LS.get('rec', []),
  opt: Object.assign({ vol: 1, shuffle: false, repeat: 0, speed: 1 }, LS.get('opt', {})),
  off: new Set(),
  offsz: LS.get('offsz', {}),
};
// La configuración se guarda dos veces (localStorage + IndexedDB) y se pide almacenamiento persistente,
// para que el iPhone no la borre y no haya que volver a escribir el ID y la carpeta.
function saveCfg(c) {
  ST.cfg = c; LS.set('cfg', c); idb.kput('cfg', c).catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
const saveFav = () => LS.set('fav', [...ST.fav]);
const savePls = () => LS.set('pls', ST.pls);
const saveOpt = () => LS.set('opt', ST.opt);

/* ---------- autenticación ----------
   Con secreto de cliente: flujo de código + PKCE, Google entrega un token de renovación y la sesión
   queda abierta (se renueva sola, sin salir de la app). Sin secreto: flujo implícito de 1 hora. */
let TOK = LS.get('tok', null); // { a: token de acceso, exp, r: token de renovación }
const REDIR = location.origin + location.pathname;
const apiBase = () => ST.cfg.apiBase || 'https://www.googleapis.com/drive/v3';
const AUTH_EP = () => ST.cfg.authBase || 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_EP = () => ST.cfg.tokenUrl || 'https://oauth2.googleapis.com/token';
const permanent = () => !!ST.cfg.secret;
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function postSW(m) { const c = navigator.serviceWorker && navigator.serviceWorker.controller; if (c) c.postMessage(m); }
function setTok(t) {
  TOK = t;
  if (t) { LS.set('tok', t); idb.kput('auth', t).catch(() => {}); } else { LS.del('tok'); idb.kdel('auth').catch(() => {}); }
  postSW({ auth: t });
}
function authUrl(prompt, state, extra) {
  const u = new URL(AUTH_EP());
  const q = { client_id: ST.cfg.clientId, redirect_uri: REDIR, response_type: 'token', scope: SCOPE, state, include_granted_scopes: 'true', ...(extra || {}) };
  if (prompt) q.prompt = prompt;
  if (ST.cfg.hint) q.login_hint = ST.cfg.hint;
  u.search = new URLSearchParams(q);
  return u.toString();
}
async function loginRedirect(prompt) {
  const st = uid(); LS.set('oauth_state', st); LS.set('oauth_ts', Date.now());
  if (!permanent()) { location.href = authUrl(prompt, st); return; }
  const ver = b64u(crypto.getRandomValues(new Uint8Array(32)));
  const ch = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver)));
  LS.set('pkce', ver); await idb.kput('pkce', ver).catch(() => {});
  location.href = authUrl(prompt || 'consent', st, { response_type: 'code', access_type: 'offline', code_challenge: ch, code_challenge_method: 'S256' });
}
function parseHashToken() {
  const hs = new URLSearchParams(location.hash.slice(1));
  if (hs.get('error')) return { err: hs.get('error') };
  if (!hs.get('access_token')) return null;
  if (hs.get('state') !== LS.get('oauth_state', null)) return { err: 'state' };
  return { tok: { a: hs.get('access_token'), exp: Date.now() + (Number(hs.get('expires_in') || 3600) - 60) * 1000 } };
}
async function tokenReq(params) {
  const r = await fetch(TOKEN_EP(), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: ST.cfg.clientId, client_secret: ST.cfg.secret, ...params }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error_description || j.error || ('Google ' + r.status)); e.code = j.error || ''; throw e; }
  return j;
}
const tokFrom = (j, oldR) => ({ a: j.access_token, exp: Date.now() + (Number(j.expires_in || 3600) - 60) * 1000, r: j.refresh_token || oldR || '' });
async function exchangeCode(code) {
  const ver = LS.get('pkce', null) || await idb.kget('pkce').catch(() => null);
  const j = await tokenReq({ grant_type: 'authorization_code', code: code.trim(), redirect_uri: REDIR, ...(ver ? { code_verifier: ver } : {}) });
  LS.del('pkce'); idb.kdel('pkce').catch(() => {});
  setTok(tokFrom(j, TOK && TOK.r));
}
function silentRefresh() {
  return new Promise((res, rej) => {
    if (!ST.cfg.clientId) return rej(new Error('sin clientId'));
    const st = uid(); LS.set('oauth_state', st);
    const f = h('iframe', { style: 'display:none', src: authUrl('none', st) });
    const done = (ok, v) => { clearTimeout(t); removeEventListener('message', on); f.remove(); ok ? res(v) : rej(new Error(v)); };
    const on = e => { if (e.origin !== location.origin || !e.data || !e.data.oauth) return; e.data.tok ? done(true, e.data.tok) : done(false, e.data.err || 'fallo'); };
    const t = setTimeout(() => done(false, 'timeout'), 9000);
    addEventListener('message', on);
    document.body.append(f);
  });
}
let refreshing = null;
function refreshToken() {
  if (ST.cfg.demo) { TOK = { a: 'demo', exp: Date.now() + 36e5 }; postSW({ auth: TOK }); return Promise.resolve(); }
  if (!refreshing) refreshing = (async () => {
    if (TOK && TOK.r && permanent()) {
      try { setTok(tokFrom(await tokenReq({ grant_type: 'refresh_token', refresh_token: TOK.r }), TOK.r)); }
      catch (e) { if (e.code === 'invalid_grant') setTok(null); throw e; }
    } else if (permanent()) throw new Error('login'); // falta entrar una vez con Google
    else setTok(await silentRefresh());
  })().finally(() => { refreshing = null; });
  return refreshing;
}
async function ensureToken() {
  if (ST.cfg.demo && !TOK) TOK = { a: 'demo', exp: Date.now() + 36e5 };
  if (!TOK || TOK.exp < Date.now() + 30000) {
    try { await refreshToken(); } catch (e) { if (navigator.onLine) needLogin(); throw new Error(navigator.onLine ? 'login' : 'sin conexión'); }
  }
}
// Renueva el token antes de que caduque, para que cambiar de canción nunca espere a Google.
const keepAlive = () => { if (TOK && TOK.r && permanent() && navigator.onLine && TOK.exp - Date.now() < 5 * 60e3) refreshToken().catch(() => {}); };
setInterval(keepAlive, 60e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAlive(); });
let loginToastShown = 0;
// Reconectar: primero en silencio (Google regresa al instante si ya entraste); si pide algo, la normal.
function reconnect() {
  if (permanent()) return loginRedirect();
  LS.set('quick_ts', Date.now()); loginRedirect('none');
}
function needLogin() {
  if (Date.now() - loginToastShown < 20000) return; loginToastShown = Date.now();
  toast('Tu sesión de Google caducó', { label: 'Reconectar', fn: reconnect }, 8000);
}
async function dfetch(url, opt = {}) {
  await ensureToken();
  const go = () => fetch(url, { ...opt, headers: { ...(opt.headers || {}), Authorization: 'Bearer ' + TOK.a } });
  let r = await go();
  if (r.status === 401) { TOK = { ...TOK, exp: 0 }; await ensureToken(); r = await go(); }
  if (!r.ok) throw new Error('Drive ' + r.status);
  return r;
}
const api = (path, params) => { const u = new URL(apiBase() + path); for (const k in (params || {})) if (params[k] !== '' && params[k] != null) u.searchParams.set(k, params[k]); return u.toString(); };

/* ---------- biblioteca ---------- */
const LIB = { songs: [], byK: new Map(), loadedAt: 0, source: '' };
function parseName(n) {
  let b = n.replace(/\.[^.]+$/, '');
  const m = b.match(/\[([\w-]{11})\]\s*$/); let yt = '';
  if (m) { yt = m[1]; b = b.slice(0, m.index).trim(); }
  b = b.replace(/\.mp4$/i, '');
  b = b.replace(/[\(\[\{][^\)\]\}]*(letra|lyric|official|oficial|video|audio|visualizer|hd|4k|remaster)[^\)\]\}]*[\)\]\}]/ig, '').replace(/\s{2,}/g, ' ').trim();
  let a = '', t = b; const i = b.indexOf(' - ');
  if (i > 0) { a = b.slice(0, i).trim(); t = b.slice(i + 3).trim(); }
  return { yt, a: a || 'Varios', t: t || b };
}
function buildSongs(files, cat) {
  const out = [];
  for (const f of files) {
    if (!(f.mimeType || '').startsWith('audio/') && !AUDIO_RE.test(f.name)) continue;
    const p = parseName(f.name); const c = p.yt && cat[p.yt];
    const s = c
      ? { a: c[0], t: c[1], g: c[2], s: c[3], e: c[4], m: c[5] || [], i: c[6], p: c[7], d: c[8] || 0, col: 'Recomendadas' }
      : { a: p.a, t: p.t, g: '', s: '', e: '', m: [], i: '', p: '', d: 0, col: 'Me gustas' };
    s.id = f.id; s.yt = p.yt; s.k = p.yt || f.id; s.sz = Number(f.size || 0); s.mime = f.mimeType || '';
    s.mt = Date.parse(f.createdTime || f.modifiedTime || 0) || 0;
    out.push(s);
  }
  return out;
}
function setLibrary(songs, source) {
  LIB.songs = songs; LIB.byK = new Map(songs.map(s => [s.k, s])); LIB.source = source; LIB.loadedAt = Date.now();
}
async function loadFromDrive() {
  const files = []; const queue = [ST.cfg.folderId]; let nf = 0;
  while (queue.length && nf++ < 80) {
    const folder = queue.shift(); let pt = '';
    do {
      const r = await dfetch(api('/files', { q: `'${folder}' in parents and trashed=false`, fields: 'nextPageToken,files(id,name,mimeType,size,createdTime,modifiedTime)', pageSize: 1000, pageToken: pt, orderBy: 'name' }));
      const j = await r.json(); pt = j.nextPageToken || '';
      for (const f of j.files || []) (f.mimeType === FOLDER_MIME ? queue.push(f.id) : files.push(f));
    } while (pt);
  }
  let cat = {};
  const cf = files.find(f => f.name === 'catalogo.json');
  if (cf) { try { cat = await (await dfetch(api('/files/' + cf.id, { alt: 'media' }))).json(); } catch (e) { console.warn('catálogo', e); } }
  const songs = buildSongs(files, cat);
  setLibrary(songs, 'drive');
  LS.set('lib', { at: Date.now(), songs });
  return songs.length;
}
function loadSnapshot() {
  const s = LS.get('lib', null);
  if (s && s.songs) { setLibrary(s.songs, 'cache'); return true; }
  return false;
}
const countBy = (list, f, multi) => { const c = new Map(); for (const s of list) for (const v of (multi ? s[f] : [s[f]])) if (v) c.set(v, (c.get(v) || 0) + 1); return c; };
const FIELDS = [['g', 'Géneros', false], ['m', 'Momentos', true], ['e', 'Décadas', false], ['i', 'Idiomas', false]];
const DEC = ['Antes de 1950', '50s', '60s', '70s', '80s', '90s', '2000s', '2010s', '2020s'];
const songsBy = (f, v) => LIB.songs.filter(s => Array.isArray(s[f]) ? s[f].includes(v) : s[f] === v);

/* ---------- carátulas ---------- */
function cover(s, cls = '') {
  const hue = hash(s.a || s.k) % 360;
  const e = h('div', { class: 'cv ' + cls, style: 'background:' + grad(hue) }, (s.t || '?').trim().charAt(0).toUpperCase());
  if (s.yt) { const im = h('img', { src: `https://i.ytimg.com/vi/${s.yt}/mqdefault.jpg`, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }); im.onerror = () => im.remove(); im.onload = () => { if (im.naturalWidth <= 120) im.remove(); }; e.append(im); }
  return e;
}
const coverUrl = s => s.yt ? `https://i.ytimg.com/vi/${s.yt}/mqdefault.jpg` : '';

/* ---------- descargas sin conexión ---------- */
const MEM = new Map();
function memPut(k, blob) {
  const old = MEM.get(k); if (old && old.url) URL.revokeObjectURL(old.url);
  MEM.delete(k); MEM.set(k, { blob, url: null });
  while (MEM.size > 5) { const [kk, v] = MEM.entries().next().value; if (kk === (cur() || {}).k) { MEM.delete(kk); MEM.set(kk, v); break; } if (v.url) URL.revokeObjectURL(v.url); MEM.delete(kk); }
}
const INFL = new Map(); // descargas en curso, para no bajar la misma canción dos veces a la vez
function blobFor(s, signal) {
  if (MEM.has(s.k)) return Promise.resolve(MEM.get(s.k).blob);
  if (INFL.has(s.k)) return INFL.get(s.k);
  const p = (async () => {
    if (ST.off.has(s.k)) { const b = await idb.get(s.k); if (b) { memPut(s.k, b); return b; } ST.off.delete(s.k); }
    const r = await dfetch(api('/files/' + s.id, { alt: 'media' }), signal ? { signal } : {});
    const b = await r.blob(); memPut(s.k, b); return b;
  })().finally(() => INFL.delete(s.k));
  INFL.set(s.k, p); return p;
}
const urlFor = (s) => { const m = MEM.get(s.k); if (!m.url) m.url = URL.createObjectURL(m.blob); return m.url; };
async function saveOffline(s) {
  if (ST.off.has(s.k)) return;
  const b = await blobFor(s);
  await idb.put(s.k, b); ST.off.add(s.k); ST.offsz[s.k] = b.size; LS.set('offsz', ST.offsz);
}
async function removeOffline(s) { await idb.del(s.k); ST.off.delete(s.k); delete ST.offsz[s.k]; LS.set('offsz', ST.offsz); }
let DLJ = null;
async function downloadMany(list, label) {
  const todo = list.filter(s => !ST.off.has(s.k));
  if (!todo.length) return toast('Todo ya está descargado');
  if (DLJ) return toast('Ya hay una descarga en curso');
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const est = todo.reduce((a, s) => a + (s.sz || 6e6), 0);
  if (todo.length > 40 && !confirm(`Se descargarán ${todo.length} canciones (≈ ${mb(est)}) en este teléfono. ¿Continuar?`)) return;
  DLJ = { total: todo.length, done: 0, fail: 0, stop: false };
  const upd = () => progToast(`Descargando ${label || ''} ${DLJ.done}/${DLJ.total}${DLJ.fail ? ' · ' + DLJ.fail + ' fallaron' : ''}`, DLJ.done / DLJ.total, () => { DLJ.stop = true; });
  upd(); let i = 0;
  const worker = async () => {
    while (!DLJ.stop && i < todo.length) {
      const s = todo[i++];
      try { await saveOffline(s); DLJ.done++; } catch (e) { DLJ.fail++; if (!navigator.onLine) { DLJ.stop = true; } }
      upd(); refreshMarks();
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  const r = DLJ; DLJ = null; progToast(null);
  toast(r.stop ? `Descarga detenida (${r.done} guardadas)` : `Listo: ${r.done} canciones guardadas para escuchar sin internet`);
  render();
}
async function saveFile(s) {
  try {
    toast('Preparando archivo…');
    const b = await blobFor(s);
    const a = h('a', { href: URL.createObjectURL(b), download: `${s.a} - ${s.t}.mp3`.replace(/[\\/:*?"<>|]/g, '_') });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    toast('Archivo guardado en Descargas del teléfono');
  } catch (e) { toast('No se pudo descargar: ' + e.message); }
}

/* ---------- reproductor ---------- */
const AU = $('#au');
const Q = { list: [], pos: -1 };
let PID = 0, failRun = 0, sleepT = null, sleepEnd = 0, seeking = false;
const cur = () => Q.list[Q.pos] || null;
function shuffleArr(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function playList(list, idx, ctxName) {
  if (!list.length) return;
  let l = [...list];
  if (ST.opt.shuffle) {
    if (idx == null) idx = Math.floor(Math.random() * l.length);
    const first = l.splice(idx, 1)[0]; l = [first, ...shuffleArr(l)]; idx = 0;
  }
  Q.list = l; Q.ctx = ctxName || ''; playAt(idx || 0);
}
/* Arranque inmediato: la fuente se asigna y play() se llama dentro del mismo toque (iPhone lo exige).
   El service worker transmite la canción desde Drive mientras llega, o la sirve desde las descargas.
   Si no hay service worker, se baja completa como antes. */
let LOADING = null, noStream = 0, PF = null, ATT = 0, lastFail = 0;
const canStream = () => !!(navigator.serviceWorker && navigator.serviceWorker.controller) && noStream < 2 && !ST.cfg.noStream;
const streamUrl = s => `stream/${encodeURIComponent(s.k)}?id=${encodeURIComponent(s.id)}&sz=${s.sz || 0}&mt=${encodeURIComponent(s.mime || '')}`;
const playable = s => navigator.onLine || ST.off.has(s.k) || MEM.has(s.k);
function playAt(pos, opt = {}) {
  let s = Q.list[pos]; if (!s) return;
  if (!playable(s)) { // sin internet: salta a la siguiente canción descargada
    const j = Q.list.findIndex((x, i) => i > pos && playable(x));
    toast('Sin conexión: “' + s.t + '” no está descargada');
    if (j < 0) { Q.pos = pos; AU.pause(); syncUI(); return; }
    pos = j; s = Q.list[pos];
  }
  Q.pos = pos; const my = ++PID; LOADING = s.k; Q.resumeAt = 0;
  if (PF && PF.k !== s.k) { PF.ctl.abort(); PF = null; }
  saveQ(opt.at || 0); syncUI();
  if (MEM.has(s.k)) return start(urlFor(s), s, my, opt, 'mem');
  if (canStream()) return start(streamUrl(s), s, my, opt, 'stream');
  AU.pause();
  blobFor(s).then(() => { if (my === PID) start(urlFor(s), s, my, opt, 'mem'); }).catch(e => fail(e, s, my, -my));
}
function start(src, s, my, opt, mode) {
  const att = ++ATT; AU.dataset.mode = mode; AU.dataset.k = s.k; AU.dataset.att = att;
  AU.src = src; AU.playbackRate = ST.opt.speed;
  if (opt.at) AU.addEventListener('loadedmetadata', () => { if (my === PID) AU.currentTime = opt.at; }, { once: true });
  AU.play().then(() => {
    if (my !== PID) return;
    failRun = 0; if (mode === 'stream') noStream = 0;
    ST.rec = [s.k, ...ST.rec.filter(k => k !== s.k)].slice(0, 40); LS.set('rec', ST.rec);
    setMedia(s);
  }).catch(e => {
    if (my !== PID || e.name === 'AbortError') return;
    if (e.name === 'NotAllowedError') { LOADING = null; syncUI(); return; } // el navegador pide tocar ▶
    fail(e, s, my, att);
  });
}
// Error de carga: si fallaba la transmisión, reintenta bajándola completa; si no, pasa a la siguiente.
AU.addEventListener('error', () => {
  const s = cur(); if (!s || AU.dataset.k !== s.k) return;
  fail(new Error('audio ' + (AU.error && AU.error.code)), s, PID, +AU.dataset.att);
});
async function fail(e, s, my, att) {
  if (my !== PID || att === lastFail) return; // play() y el evento error avisan del mismo fallo
  lastFail = att;
  console.warn('reproducción', e);
  if (AU.dataset.mode === 'stream' && AU.dataset.k === s.k && navigator.onLine) {
    noStream++; AU.dataset.mode = 'retry';
    try { if (TOK && TOK.exp < Date.now() + 60e3) await refreshToken(); await blobFor(s); if (my === PID) start(urlFor(s), s, my, {}, 'mem'); return; }
    catch (e2) { if (my !== PID) return; e = e2; }
  }
  failRun++; LOADING = null;
  toast(navigator.onLine ? (e.message === 'login' ? 'Reconecta tu cuenta de Google para seguir' : 'No se pudo cargar “' + s.t + '”') : 'Sin conexión: “' + s.t + '” no está descargada');
  if (e.message !== 'login' && failRun < 4 && Q.pos < Q.list.length - 1) { await sleep(700); if (my === PID) playAt(Q.pos + 1); } else { failRun = 0; syncUI(); }
}
AU.addEventListener('playing', () => { if (LOADING) { LOADING = null; syncUI(); } });
AU.addEventListener('waiting', () => { const s = cur(); if (s && !LOADING && !AU.paused) { LOADING = s.k; syncUI(); } });
// Precarga la siguiente cuando la actual ya lleva un rato sonando (así no le roba internet al arranque).
function prefetchNext() {
  const n = Q.list[Q.pos + 1]; if (!n || MEM.has(n.k) || ST.off.has(n.k) || !navigator.onLine || (PF && PF.k === n.k)) return;
  const ctl = new AbortController(); PF = { k: n.k, ctl };
  blobFor(n, ctl.signal).catch(() => {}).finally(() => { if (PF && PF.k === n.k) PF = null; });
}
function next(auto) {
  if (!Q.list.length) return;
  if (auto && ST.opt.repeat === 2) { AU.currentTime = 0; AU.play(); return; }
  if (Q.pos < Q.list.length - 1) playAt(Q.pos + 1);
  else if (ST.opt.repeat === 1) playAt(0);
  else if (auto) { AU.pause(); syncUI(); }
}
function prev() {
  if (AU.currentTime > 3 || Q.pos <= 0) { AU.currentTime = 0; if (Q.pos <= 0 && ST.opt.repeat === 1 && AU.currentTime < 1) playAt(Q.list.length - 1); return; }
  playAt(Q.pos - 1);
}
function toggle() {
  if (!cur()) return;
  if (!AU.src || AU.dataset.k !== cur().k) { playAt(Q.pos, { at: Q.resumeAt || 0 }); return; }
  if (AU.paused) AU.play().catch(() => {}); else { AU.pause(); LOADING = null; }
  syncUI();
}
function toggleShuffle() {
  ST.opt.shuffle = !ST.opt.shuffle; saveOpt();
  if (ST.opt.shuffle && Q.pos >= 0) { const rest = shuffleArr(Q.list.slice(Q.pos + 1)); Q.list = [...Q.list.slice(0, Q.pos + 1), ...rest]; }
  syncUI();
}
function cycleRepeat() { ST.opt.repeat = (ST.opt.repeat + 1) % 3; saveOpt(); syncUI(); }
function addNext(s) { if (!cur()) { playList([s], 0); return; } Q.list.splice(Q.pos + 1, 0, s); toast('Se reproducirá a continuación'); saveQ(); }
function addQueue(s) { if (!cur()) { playList([s], 0); return; } Q.list.push(s); toast('Añadida a la cola'); saveQ(); }
const toggleFav = s => { ST.fav.has(s.k) ? ST.fav.delete(s.k) : ST.fav.add(s.k); saveFav(); syncUI(); };
function saveQ(t) { LS.set('q', { ks: Q.list.map(s => s.k), pos: Q.pos, t: t != null ? t : (AU.currentTime || 0) }); }
function restoreQ() {
  const q = LS.get('q', null); if (!q) return;
  Q.list = q.ks.map(k => LIB.byK.get(k)).filter(Boolean);
  Q.pos = Math.min(q.pos, Q.list.length - 1); Q.resumeAt = q.t || 0;
}
function setSleep(min) {
  clearTimeout(sleepT); sleepT = null; sleepEnd = 0;
  if (min === 'end') { sleepEnd = -1; toast('Se detendrá al terminar esta canción'); }
  else if (min) { sleepEnd = Date.now() + min * 60000; sleepT = setTimeout(() => { AU.pause(); sleepEnd = 0; toast('Temporizador: música detenida'); syncUI(); }, min * 60000); toast('Se detendrá en ' + min + ' min'); }
  else toast('Temporizador apagado');
  syncUI();
}
function setMedia(s) {
  if (!('mediaSession' in navigator)) return;
  const art = coverUrl(s);
  navigator.mediaSession.metadata = new MediaMetadata({ title: s.t, artist: s.a, album: s.g || 'Mi Música', artwork: art ? [{ src: art, sizes: '320x180', type: 'image/jpeg' }] : [] });
  const set = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch { } };
  set('play', () => AU.play()); set('pause', () => AU.pause()); set('nexttrack', () => next()); set('previoustrack', () => prev());
  set('seekto', d => { AU.currentTime = d.seekTime; }); set('seekbackward', () => { AU.currentTime -= 10; }); set('seekforward', () => { AU.currentTime += 10; });
}
AU.addEventListener('ended', () => { if (sleepEnd === -1) { sleepEnd = 0; AU.pause(); syncUI(); toast('Temporizador: música detenida'); return; } next(true); });
AU.addEventListener('play', syncUI); AU.addEventListener('pause', () => { syncUI(); saveQ(); });
AU.addEventListener('timeupdate', () => {
  const d = AU.duration || (cur() && cur().d * 60) || 0, t = AU.currentTime;
  if (t > 15 && !AU.paused) prefetchNext();
  const mi = $('#mini .bar i'); if (mi) mi.style.width = d ? (100 * t / d) + '%' : '0';
  const sk = $('#now input[type=range]'); if (sk && !seeking) { sk.max = d || 0; sk.value = t; sk.style.setProperty('--p', d ? (100 * t / d) + '%' : '0%'); }
  const a = $('#now .t1'), b = $('#now .t2'); if (a) a.textContent = fmt(t); if (b) b.textContent = fmt(d);
  if ('mediaSession' in navigator && navigator.mediaSession.setPositionState && isFinite(d) && d > 0) { try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(t, d), playbackRate: AU.playbackRate }); } catch { } }
});
setInterval(() => { if (!AU.paused) saveQ(); }, 6000);
AU.volume = ST.opt.vol;

/* ---------- UI: hojas, avisos ---------- */
let toastT = null;
function toast(msg, action, ms = 3200) {
  const t = $('#toast'); t.replaceChildren(...[h('span', {}, msg), action && h('button', { on: { click: () => { t.classList.remove('show'); action.fn(); } } }, action.label)].filter(Boolean));
  t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}
function progToast(msg, frac, onCancel) {
  const t = $('#toast');
  if (msg == null) { t.classList.remove('show'); return; }
  clearTimeout(toastT);
  t.replaceChildren(...[h('div', { style: 'min-width:200px' }, h('div', {}, msg), h('div', { class: 'prog' }, h('i', { style: `width:${Math.round(frac * 100)}%` }))), onCancel && h('button', { on: { click: onCancel } }, 'Detener')].filter(Boolean));
  t.classList.add('show');
}
function sheet(o) {
  const s = $('#sheet'); const close = () => s.classList.remove('show');
  const box = h('div', { class: 'box', on: { click: e => e.stopPropagation() } },
    (o.title || o.sub) && h('div', { class: 'hd' }, h('b', {}, o.title || ''), o.sub && h('span', {}, o.sub)),
    o.items.filter(Boolean).map(it => h('button', { class: 'it' + (it.on ? ' on' : ''), on: { click: () => { close(); it.fn && it.fn(); } } }, it.icon && ic(it.icon), it.label)));
  s.replaceChildren(box); s.onclick = close; s.classList.add('show');
}
function ask(msg, def) { return (prompt(msg, def || '') || '').trim(); }

/* ---------- menús de canción ---------- */
function songMenu(s, ctx = {}) {
  const fav = ST.fav.has(s.k), off = ST.off.has(s.k);
  sheet({
    title: s.t, sub: s.a, items: [
      { icon: fav ? 'heartf' : 'heart', label: fav ? 'Quitar de Favoritas' : 'Añadir a Favoritas', fn: () => { toggleFav(s); refreshMarks(); }, on: fav },
      { icon: 'plus', label: 'Añadir a una playlist…', fn: () => pickPlaylist(s) },
      { icon: 'queue', label: 'Reproducir a continuación', fn: () => addNext(s) },
      { icon: 'queue', label: 'Añadir a la cola', fn: () => addQueue(s) },
      { icon: off ? 'trash' : 'dl', label: off ? 'Quitar descarga (liberar espacio)' : 'Descargar para escuchar sin internet', fn: async () => { if (off) { await removeOffline(s); toast('Descarga eliminada'); } else { try { toast('Descargando…'); await saveOffline(s); toast('Lista para escuchar sin internet'); } catch (e) { toast('Falló la descarga: ' + e.message); } } refreshMarks(); syncUI(); } },
      { icon: 'dl', label: 'Guardar MP3 en el teléfono', fn: () => saveFile(s) },
      { icon: 'user', label: 'Ir al artista', fn: () => go('/artist/' + encodeURIComponent(s.a)) },
      ctx.plId && { icon: 'trash', label: 'Quitar de esta playlist', fn: () => { const p = ST.pls.find(x => x.id === ctx.plId); p.ks = p.ks.filter(k => k !== s.k); savePls(); render(); } },
    ],
  });
}
function pickPlaylist(s) {
  sheet({
    title: 'Añadir a una playlist', sub: s.t, items: [
      { icon: 'plus', label: 'Nueva playlist…', fn: () => { const n = ask('Nombre de la playlist'); if (!n) return; const p = { id: uid(), name: n, ks: [s.k] }; ST.pls.push(p); savePls(); toast('Playlist “' + n + '” creada'); } },
      ...ST.pls.map(p => ({ icon: p.ks.includes(s.k) ? 'check' : 'note', label: p.name + ' · ' + p.ks.length, fn: () => { if (!p.ks.includes(s.k)) p.ks.push(s.k); savePls(); toast('Añadida a “' + p.name + '”'); } })),
    ],
  });
}

/* ---------- vistas ---------- */
const main = $('#main');
function go(path) { location.hash = '#' + path; }
function songRow(s, list, i, ctx) {
  const tap = () => {
    if (cur() && cur().k === s.k && AU.dataset.k === s.k) { AU.paused ? toggle() : openNow(); return; }
    if (ctx.queue) playAt(i); else playList(list(), i, ctx.name);
  };
  const row = h('div', { class: 'row', 'data-k': s.k, on: { click: tap } },
    cover(s),
    h('div', { class: 't' }, h('b', {}, s.t), h('span', {}, ST.off.has(s.k) && h('em', { class: 'od', style: 'font-style:normal;display:flex' }, ic('check')), s.a)),
    ib('more', () => songMenu(s, ctx), '', 'Más opciones'));
  row.querySelector('.od') && (row.querySelector('.od svg').style.cssText = 'font-size:14px;color:var(--g)');
  if (cur() && cur().k === s.k) row.classList.add('on');
  return row;
}
function refreshMarks() {
  document.querySelectorAll('.row[data-k]').forEach(r => r.classList.toggle('on', !!cur() && cur().k === r.dataset.k));
}
const SORTS = { artist: ['Artista', (a, b) => a.a.localeCompare(b.a, 'es') || a.t.localeCompare(b.t, 'es')], title: ['Título', (a, b) => a.t.localeCompare(b.t, 'es')], recent: ['Más recientes', (a, b) => b.mt - a.mt], manual: ['Orden de la playlist', null] };
function collView(o) {
  let sub = null, sort = o.sort || 'artist', lim = 120;
  const root = h('div', { class: 'view' });
  const hue = o.hue != null ? o.hue : hash(o.title) % 360;
  const listBox = h('div');
  const chipBox = h('div', { class: 'chips' });
  const sortSel = h('select', { class: 'sel', on: { change: e => { sort = e.target.value; lim = 120; draw(); } } }, Object.entries(SORTS).filter(([k]) => k !== 'manual' || o.manual).map(([k, v]) => h('option', { value: k, selected: k === sort }, v[0])));
  const subs = [...countBy(o.songs, o.subField || 'g', o.subMulti)].sort((a, b) => b[1] - a[1]);
  const visible = () => { let l = o.songs; if (sub != null) l = l.filter(s => Array.isArray(s[o.subField]) ? s[o.subField].includes(sub) : s[o.subField || 'g'] === sub); if (sort !== 'manual') l = [...l].sort(SORTS[sort][1]); return l; };
  function draw() {
    const l = visible();
    chipBox.replaceChildren(...(subs.length > 1 ? [h('button', { class: 'chip' + (sub == null ? ' on' : ''), on: { click: () => { sub = null; lim = 120; draw(); } } }, 'Todo'), ...subs.slice(0, 30).map(([k, n]) => h('button', { class: 'chip' + (sub === k ? ' on' : ''), on: { click: () => { sub = k; lim = 120; draw(); } } }, k + ' · ' + n))] : []));
    put(listBox, (l.length ? l.slice(0, lim).map((s, i) => songRow(s, visible, i, { name: o.title, plId: o.plId })) : [h('div', { class: 'empty' }, o.empty || 'No hay canciones aquí todavía.')]),
      l.length > lim && h('button', { class: 'more', on: { click: () => { lim += 200; draw(); } } }, 'Mostrar más (' + (l.length - lim) + ')'));
  }
  const nOff = o.songs.filter(s => ST.off.has(s.k)).length;
  const dlBtn = o.songs.length ? ib('dl', () => nOff === o.songs.length ? toast('Ya está todo descargado') : downloadMany(o.songs, o.title), nOff === o.songs.length ? 'on' : '', 'Descargar todo') : null;
  if (dlBtn && nOff === o.songs.length) dlBtn.style.color = 'var(--g)';
  root.append(
    h('div', { class: 'hero', style: `background:linear-gradient(${`hsl(${hue} 55% 34%)`},var(--bg))` },
      h('button', { class: 'bk', on: { click: () => history.back() }, 'aria-label': 'Volver' }, ic('back')),
      h('div', { class: 'cvb', style: 'background:' + grad(hue) }, o.icon ? ic(o.icon) : (o.title || '?').charAt(0)),
      h('div', {}, h('p', {}, o.kicker || ''), h('h1', {}, o.title), h('p', {}, o.songs.length + ' canciones' + (nOff ? ' · ' + nOff + ' sin conexión' : '')))),
    h('div', { class: 'acts' },
      dlBtn, ib('shuffle', () => { toggleShuffle(); render(); }, ST.opt.shuffle ? 'on' : '', 'Aleatorio'),
      o.menu && ib('more', o.menu, '', 'Más'),
      h('button', { class: 'play', 'aria-label': 'Reproducir', on: { click: () => playList(visible(), ST.opt.shuffle ? null : 0, o.title) } }, ic('play'))),
    subs.length > 1 ? chipBox : "",
    h('div', { style: 'display:flex;justify-content:flex-end;margin:2px 0 6px' }, sortSel),
    listBox);
  if (o.manual) { /* sort manual */ }
  draw(); return root;
}
function tileGrid(items, field, base) {
  return h('div', { class: 'tiles' }, items.map(([k, n], i) => h('button', { class: 'tile', style: 'background:' + grad(Math.round(i * 360 / Math.max(items.length, 1)) % 360), on: { click: () => go(`/c/${field}/${encodeURIComponent(k)}`) } }, h('b', {}, k), h('small', {}, n + ' canciones'))));
}
const greet = () => { const x = new Date().getHours(); return x < 6 ? 'Buenas noches' : x < 12 ? 'Buenos días' : x < 20 ? 'Buenas tardes' : 'Buenas noches'; };
function shelfCards(list, name) {
  return h('div', { class: 'shelf' }, list.map((s, i) => h('button', { class: 'card', on: { click: () => playList(list, i, name) } }, cover(s), h('b', {}, s.t), h('span', {}, s.a))));
}
let homeTab = 'g';
function viewHome() {
  const S = LIB.songs;
  const recents = ST.rec.map(k => LIB.byK.get(k)).filter(Boolean).slice(0, 15);
  const newest = [...S].sort((a, b) => b.mt - a.mt).slice(0, 20);
  const quick = [
    ['Favoritas', 'heartf', 330, '/fav'], ['Tus Me gustas', 'heartf', 280, '/col/Me gustas'], ['Recomendadas', 'note', 150, '/col/Recomendadas'],
    ['Descargadas', 'check', 140, '/dl'], ['Recién añadidas', 'clock', 30, '/new'], ['Mezcla aleatoria', 'shuffle', 210, null],
  ];
  const root = h('div', { class: 'view' },
    h('div', { class: 'top' }, h('div', { class: 'brand' }, h('img', { src: 'logo-marca.svg', alt: 'Magnus Kairos' }), h('h1', {}, greet())), ib('gear', () => go('/settings'), '', 'Ajustes')),
    h('div', { class: 'quick' }, quick.map(([t, icn, hue, to]) => h('button', { class: 'q', on: { click: () => to ? go(to) : (ST.opt.shuffle || toggleShuffle(), playList(S, null, 'Mezcla aleatoria')) } }, h('i', { style: 'background:' + grad(hue) }, ic(icn)), h('b', {}, t)))),
    recents.length ? [h('div', { class: 'sec' }, h('h2', {}, 'Escuchado recientemente')), shelfCards(recents, 'Recientes')] : null,
    newest.length ? [h('div', { class: 'sec' }, h('h2', {}, 'Recién añadidas'), h('a', { href: '#/new' }, 'Ver todo')), shelfCards(newest, 'Recién añadidas')] : null,
    h('div', { class: 'sec' }, h('h2', {}, 'Explorar todo')),
    h('div', { class: 'chips' }, FIELDS.map(([f, n]) => h('button', { class: 'chip' + (homeTab === f ? ' on' : ''), on: { click: () => { homeTab = f; render(); } } }, n))));
  const [f, , multi] = FIELDS.find(x => x[0] === homeTab);
  let items = [...countBy(S, f, multi)];
  items = f === 'e' ? DEC.filter(d => items.find(x => x[0] === d)).map(d => items.find(x => x[0] === d)) : items.sort((a, b) => b[1] - a[1]);
  root.append(items.length ? tileGrid(items, f) : h('div', { class: 'empty' }, 'Las categorías aparecen cuando la carpeta incluye catalogo.json.'));
  return root;
}
function viewSearch() {
  let q = LS.get('lastq', '');
  const out = h('div'); const inp = h('input', { type: 'search', placeholder: '¿Qué quieres escuchar?', value: q, autocomplete: 'off', enterkeyhint: 'search' });
  const draw = () => {
    const n = norm(inp.value.trim()); LS.set('lastq', inp.value);
    if (!n) { put(out, h('div', { class: 'sec' }, h('h2', {}, 'Explora tus géneros')), tileGrid([...countBy(LIB.songs, 'g')].sort((a, b) => b[1] - a[1]).slice(0, 12), 'g')); return; }
    const res = LIB.songs.filter(s => norm(s.t + ' ' + s.a + ' ' + s.g + ' ' + s.s).includes(n));
    const arts = [...countBy(res, 'a')].sort((a, b) => b[1] - a[1]).slice(0, 8);
    const lst = res.slice(0, 80);
    put(out,
      arts.length ? [h('div', { class: 'sec' }, h('h2', {}, 'Artistas')), h('div', { class: 'chips' }, arts.map(([a, c]) => h('button', { class: 'chip', on: { click: () => go('/artist/' + encodeURIComponent(a)) } }, a + ' · ' + c)))] : null,
      h('div', { class: 'sec' }, h('h2', {}, 'Canciones'), h('a', {}, res.length + ' resultados')),
      lst.length ? lst.map((s, i) => songRow(s, () => lst, i, { name: 'Búsqueda' })) : h('div', { class: 'empty' }, 'Sin resultados para “' + inp.value + '”'));
  };
  let t; inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(draw, 160); });
  draw();
  const root = h('div', { class: 'view' }, h('div', { class: 'top' }, h('h1', {}, 'Buscar')), h('div', { class: 'srch' }, ic('search'), inp), out);
  setTimeout(() => { if (!inp.value) inp.focus(); }, 50);
  return root;
}
function listItem(icn, hue, title, sub, fn) {
  return h('button', { class: 'row', on: { click: fn } }, h('div', { class: 'cv', style: 'background:' + grad(hue) }, ic(icn)), h('div', { class: 't' }, h('b', {}, title), h('span', {}, sub)));
}
function viewLib() {
  const root = h('div', { class: 'view' },
    h('div', { class: 'top' }, h('h1', {}, 'Tu biblioteca'), ib('plus', () => { const n = ask('Nombre de la nueva playlist'); if (!n) return; ST.pls.push({ id: uid(), name: n, ks: [] }); savePls(); render(); }, '', 'Nueva playlist')),
    listItem('heartf', 330, 'Favoritas', ST.fav.size + ' canciones', () => go('/fav')),
    listItem('check', 140, 'Descargadas', ST.off.size + ' sin conexión', () => go('/dl')),
    listItem('note', 210, 'Todas las canciones', LIB.songs.length + ' canciones', () => go('/all')),
    listItem('user', 260, 'Artistas', countBy(LIB.songs, 'a').size + ' artistas', () => go('/artists')),
    h('div', { class: 'sec' }, h('h2', {}, 'Playlists')),
    ST.pls.length ? ST.pls.map(p => listItem('note', hash(p.name) % 360, p.name, p.ks.length + ' canciones', () => go('/pl/' + p.id))) : h('div', { class: 'empty' }, 'Crea tu primera playlist con el botón +'));
  return root;
}
function viewArtists() {
  const arts = [...countBy(LIB.songs, 'a')].sort((a, b) => a[0].localeCompare(b[0], 'es'));
  return h('div', { class: 'view' }, h('div', { class: 'top' }, h('h1', {}, 'Artistas')), arts.map(([a, n]) => listItem('user', hash(a) % 360, a, n + ' canciones', () => go('/artist/' + encodeURIComponent(a)))));
}
function viewDl() {
  const l = LIB.songs.filter(s => ST.off.has(s.k));
  const size = l.reduce((a, s) => a + (ST.offsz[s.k] || 0), 0);
  const v = collView({ title: 'Descargadas', kicker: 'Sin conexión', songs: l, hue: 140, icon: 'check', empty: 'Todavía no descargaste nada. Abre el menú ⋯ de una canción, o usa el botón de descarga de una playlist o género.', menu: l.length ? () => sheet({ title: 'Descargadas', sub: mb(size) + ' en este teléfono', items: [{ icon: 'trash', label: 'Quitar todas las descargas', fn: async () => { if (!confirm('¿Borrar las ' + l.length + ' canciones descargadas del teléfono?')) return; await idb.clear(); ST.off.clear(); ST.offsz = {}; LS.set('offsz', {}); toast('Descargas borradas'); render(); } }] }) : null });
  return v;
}
function viewCategory(field, value) {
  const f = FIELDS.find(x => x[0] === field);
  const list = songsBy(field, value);
  return collView({ title: value, kicker: f ? f[1].replace(/s$/, '') : '', songs: list, subField: field === 'g' ? 's' : 'g', subMulti: false, hue: hash(value) % 360 });
}
function viewPlaylist(id) {
  const p = ST.pls.find(x => x.id === id); if (!p) return h('div', { class: 'view empty' }, 'Playlist no encontrada');
  const list = p.ks.map(k => LIB.byK.get(k)).filter(Boolean);
  return collView({
    title: p.name, kicker: 'Playlist', songs: list, sort: 'manual', manual: true, plId: p.id, hue: hash(p.name) % 360, icon: 'note',
    empty: 'Esta playlist está vacía. Añade canciones desde el menú ⋯ de cualquier canción.',
    menu: () => sheet({ title: p.name, items: [
      { icon: 'note', label: 'Cambiar nombre', fn: () => { const n = ask('Nuevo nombre', p.name); if (n) { p.name = n; savePls(); render(); } } },
      { icon: 'trash', label: 'Eliminar playlist', fn: () => { if (confirm('¿Eliminar “' + p.name + '”?')) { ST.pls = ST.pls.filter(x => x.id !== p.id); savePls(); go('/lib'); } } }] }),
  });
}
/* ---------- carpetas: la biblioteca acomodada como un explorador (sin mover nada en Drive) ---------- */
const NOCAT = 'Sin clasificar';
const letterOf = a => { const c = norm(a).replace(/^(the|los|las|la|el|les)\s+/, '').charAt(0).toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; };
const FOLD = {
  genero: { name: 'Géneros', icon: 'note', hue: 150, lv: [s => s.g || NOCAT, s => s.s || NOCAT] },
  artista: { name: 'Artistas A–Z', icon: 'user', hue: 260, lv: [s => letterOf(s.a), s => s.a], alpha: true },
  decada: { name: 'Décadas', icon: 'clock', hue: 30, lv: [s => s.e || NOCAT, s => s.g || NOCAT], order: DEC },
  momento: { name: 'Momentos', icon: 'moon', hue: 200, lv: [s => (s.m && s.m.length ? s.m : [NOCAT]), s => s.g || NOCAT] },
  idioma: { name: 'Idiomas', icon: 'speed', hue: 330, lv: [s => s.i || NOCAT, s => s.g || NOCAT] },
  pais: { name: 'Países', icon: 'home', hue: 90, lv: [s => s.p || NOCAT, s => s.a] },
  coleccion: { name: 'Colecciones', icon: 'heartf', hue: 280, lv: [s => s.col || NOCAT, s => s.g || NOCAT] },
};
const vals = (f, s) => { const v = f(s); return Array.isArray(v) ? v : [v]; };
function groupBy(list, f) { const m = new Map(); for (const s of list) for (const v of vals(f, s)) { if (!m.has(v)) m.set(v, []); m.get(v).push(s); } return m; }
function sortGroups(m, fd) {
  const e = [...m];
  if (fd.order) return e.sort((a, b) => (fd.order.indexOf(a[0]) + 1 || 99) - (fd.order.indexOf(b[0]) + 1 || 99));
  if (fd.alpha) return e.sort((a, b) => (a[0] === '#') - (b[0] === '#') || a[0].localeCompare(b[0], 'es'));
  return e.sort((a, b) => (a[0] === NOCAT) - (b[0] === NOCAT) || b[1].length - a[1].length);
}
const fpath = (...p) => '/f/' + p.map(encodeURIComponent).join('/');
function folderHead(title, kicker, songs, hue, icon) {
  const nOff = songs.filter(s => ST.off.has(s.k)).length;
  return [
    h('div', { class: 'hero', style: `background:linear-gradient(hsl(${hue} 55% 34%),var(--bg))` },
      h('button', { class: 'bk', on: { click: () => history.back() }, 'aria-label': 'Volver' }, ic('back')),
      h('div', { class: 'cvb', style: 'background:' + grad(hue) }, ic(icon || 'folder')),
      h('div', {}, h('p', {}, kicker), h('h1', {}, title), h('p', {}, songs.length + ' canciones' + (nOff ? ' · ' + nOff + ' sin conexión' : '')))),
    h('div', { class: 'acts' },
      ib('dl', () => downloadMany(songs, title), nOff === songs.length ? 'on' : '', 'Descargar todo'),
      ib('shuffle', () => { toggleShuffle(); render(); }, ST.opt.shuffle ? 'on' : '', 'Aleatorio'),
      h('span'),
      h('button', { class: 'play', 'aria-label': 'Reproducir', on: { click: () => playList(songs, ST.opt.shuffle ? null : 0, title) } }, ic('play'))),
  ];
}
function viewFolders(parts) {
  const [scheme, v1, v2] = parts.slice(1);
  const fd = FOLD[scheme];
  if (!fd) {
    return h('div', { class: 'view' }, h('div', { class: 'top' }, h('h1', {}, 'Carpetas')),
      h('p', { class: 'note' }, 'Tu música acomodada en carpetas. Cada carpeta se puede reproducir o descargar completa.'),
      Object.entries(FOLD).map(([k, f]) => listItem('folder', f.hue, f.name, groupBy(LIB.songs, f.lv[0]).size + ' carpetas', () => go(fpath(k)))));
  }
  if (v1 == null) {
    const g = sortGroups(groupBy(LIB.songs, fd.lv[0]), fd);
    return h('div', { class: 'view' }, h('div', { class: 'top' }, ib('back', () => history.back(), '', 'Volver'), h('h1', {}, fd.name), h('span')),
      g.map(([k, l]) => listItem('folder', hash(k) % 360, k, l.length + ' canciones', () => go(fpath(scheme, k)))));
  }
  const inV1 = LIB.songs.filter(s => vals(fd.lv[0], s).includes(v1));
  if (v2 == null) {
    const g = sortGroups(groupBy(inV1, fd.lv[1]), fd.alpha ? fd : {});
    if (g.length <= 1) return collView({ title: v1, kicker: fd.name, songs: inV1, hue: hash(v1) % 360, icon: 'folder' });
    return h('div', { class: 'view' }, folderHead(v1, fd.name, inV1, hash(v1) % 360, 'folder'),
      h('div', { class: 'sec' }, h('h2', {}, g.length + ' carpetas')),
      g.map(([k, l]) => listItem('folder', hash(k) % 360, k, l.length + ' canciones', () => go(fpath(scheme, v1, k)))));
  }
  return collView({ title: v2, kicker: fd.name + ' › ' + v1, songs: inV1.filter(s => vals(fd.lv[1], s).includes(v2)), hue: hash(v2) % 360, icon: 'folder' });
}
function viewQueue() {
  const up = Q.list.slice(Q.pos + 1);
  return h('div', { class: 'view' }, h('div', { class: 'top' }, ib('back', () => history.back()), h('h1', {}, 'Cola'), h('span')),
    cur() ? [h('div', { class: 'sec' }, h('h2', {}, 'Sonando')), songRow(cur(), () => [cur()], 0, {})] : null,
    h('div', { class: 'sec' }, h('h2', {}, 'A continuación'), up.length ? h('a', { on: { click: () => { Q.list = Q.list.slice(0, Q.pos + 1); render(); } } }, 'Vaciar') : null),
    up.length ? up.slice(0, 200).map((s, i) => songRow(s, () => Q.list, Q.pos + 1 + i, { name: Q.ctx, queue: true })) : h('div', { class: 'empty' }, 'No hay más canciones en la cola.'));
}
function viewSettings() {
  const info = h('div', { class: 'note' }, 'Calculando almacenamiento…');
  if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(e => { info.textContent = `Descargas: ${ST.off.size} canciones · ${mb(Object.values(ST.offsz).reduce((a, b) => a + b, 0))}. Espacio usado por la app: ${mb(e.usage || 0)} de ${mb(e.quota || 0)} disponibles.`; });
  const exp = () => { const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ fav: [...ST.fav], pls: ST.pls }, null, 1)], { type: 'application/json' })), download: 'mi-musica-respaldo.json' }); document.body.append(a); a.click(); a.remove(); };
  const imp = h('input', { type: 'file', accept: 'application/json', style: 'display:none', on: { change: async e => { try { const j = JSON.parse(await e.target.files[0].text()); ST.fav = new Set(j.fav || []); ST.pls = j.pls || []; saveFav(); savePls(); toast('Respaldo importado'); render(); } catch { toast('Archivo no válido'); } } } });
  return h('div', { class: 'view' }, h('div', { class: 'top' }, ib('back', () => history.back()), h('h1', {}, 'Ajustes'), h('span')),
    h('div', { class: 'sec' }, h('h2', {}, 'Cuenta de Google')),
    h('p', { class: 'note' }, ST.cfg.demo ? 'Modo demostración.' : (TOK && TOK.r ? 'Sesión permanente activa: se renueva sola. ' : permanent() ? 'Falta entrar con Google para activar la sesión permanente. ' : 'Cuando la sesión caduca, la app te pide «Reconectar»: es un toque y no tienes que escribir nada. ') + 'La app solo tiene permiso de lectura sobre tu Drive y todo se guarda solo en este teléfono.'),
    h('button', { class: permanent() ? 'btn' : 'btn sec2', on: { click: () => loginRedirect('select_account consent') } }, 'Reconectar / cambiar cuenta'),
    h('button', { class: 'btn sec2', on: { click: () => { setTok(null); toast('Sesión cerrada'); } } }, 'Cerrar sesión'),
    h('div', { class: 'sec' }, h('h2', {}, 'Enlace de configuración')),
    h('p', { class: 'note' }, 'Guárdalo en tus Notas: si algún día la app se borra o cambias de teléfono, ábrelo y queda configurada sin escribir nada. ' + (permanent() ? 'Contiene tu secreto: no lo compartas.' : 'No lo compartas.') + ''),
    h('button', { class: 'btn sec2', on: { click: async () => { const l = confLink(); try { await navigator.clipboard.writeText(l); toast('Enlace copiado'); } catch { ask('Copia este enlace', l); } } } }, 'Copiar enlace de configuración'),
    h('div', { class: 'sec' }, h('h2', {}, 'Reproducción')),
    h('p', { class: 'note' }, canStream() ? 'Las canciones empiezan a sonar mientras se cargan.' : 'Cada canción se descarga completa antes de sonar' + (navigator.serviceWorker && navigator.serviceWorker.controller ? '.' : ' (cierra y vuelve a abrir la app para activar la carga rápida).')),
    h('button', { class: 'btn sec2', on: { click: () => { saveCfg({ ...ST.cfg, noStream: !ST.cfg.noStream }); noStream = 0; render(); } } }, ST.cfg.noStream ? 'Activar carga rápida' : 'Desactivar carga rápida (si alguna canción falla)'),
    h('div', { class: 'sec' }, h('h2', {}, 'Carpeta de música')),
    h('p', { class: 'note' }, 'Carpeta actual: ' + (ST.cfg.folderId || '—') + ' · ' + LIB.songs.length + ' canciones (' + (LIB.source === 'drive' ? 'actualizado ahora' : 'copia guardada') + ')'),
    h('button', { class: 'btn', on: { click: async () => { try { toast('Actualizando…'); const n = await loadFromDrive(); toast(n + ' canciones en tu carpeta'); render(); } catch (e) { toast('No se pudo actualizar: ' + e.message); } } } }, 'Actualizar biblioteca'),
    h('button', { class: 'btn sec2', on: { click: () => { saveCfg({ ...ST.cfg, folderId: '' }); location.hash = ''; location.reload(); } } }, 'Cambiar carpeta'),
    h('div', { class: 'sec' }, h('h2', {}, 'Almacenamiento')), info,
    h('button', { class: 'btn sec2', on: { click: async () => { if (!confirm('¿Borrar todas las canciones descargadas?')) return; await idb.clear(); ST.off.clear(); ST.offsz = {}; LS.set('offsz', {}); toast('Descargas borradas'); render(); } } }, 'Borrar descargas'),
    h('div', { class: 'sec' }, h('h2', {}, 'Respaldo')),
    h('p', { class: 'note' }, 'Guarda tus playlists y favoritas en un archivo, por si cambias de teléfono.'),
    h('button', { class: 'btn sec2', on: { click: exp } }, 'Exportar'), h('button', { class: 'btn sec2', on: { click: () => imp.click() } }, 'Importar'), imp);
}
const confLink = () => REDIR + '#conf=' + b64u(new TextEncoder().encode(JSON.stringify({ c: ST.cfg.clientId, s: ST.cfg.secret || '', f: ST.cfg.folderId })));
function readConf(str) { try { const b = atob(str.replace(/-/g, '+').replace(/_/g, '/')); const j = JSON.parse(new TextDecoder().decode(Uint8Array.from(b, c => c.charCodeAt(0)))); return j.c && j.f ? j : null; } catch { return null; } }
const folderIdFrom = v => { const m = v.match(/folders\/([\w-]+)/) || v.match(/[?&]id=([\w-]+)/) || (v.trim().match(/^[\w-]{20,}$/) && [0, v.trim()]); return m ? m[1] : ''; };
function viewSetup(msg) {
  const cid = h('input', { type: 'text', placeholder: '123456789-abc….apps.googleusercontent.com', value: ST.cfg.clientId || '', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' });
  const fol = h('input', { type: 'text', placeholder: 'https://drive.google.com/drive/folders/…', value: ST.cfg.folderId ? 'https://drive.google.com/drive/folders/' + ST.cfg.folderId : '', autocapitalize: 'off', autocomplete: 'off' });
  return h('div', { class: 'view' }, h('div', { class: 'top' }, h('div', { class: 'brand' }, h('img', { src: 'logo-marca.svg', alt: '' }), h('h1', {}, 'Conecta tu Drive'))),
    h('p', { class: 'note' }, 'Esta app lee tu música directamente de tu Google Drive y te deja descargarla al teléfono. Se configura una sola vez: la app lo guarda en este teléfono.'),
    msg && h('p', { style: 'color:#ff8a80' }, msg),
    h('label', { class: 'field' }, h('span', {}, 'ID de cliente de Google'), cid),
    h('label', { class: 'field' }, h('span', {}, 'Enlace de tu carpeta de música en Drive'), fol),
    h('button', { class: 'btn', on: { click: () => {
      const f = folderIdFrom(fol.value);
      if (!cid.value.trim() || !f) return toast('Falta el ID de cliente o el enlace de la carpeta');
      saveCfg({ ...ST.cfg, clientId: cid.value.trim(), folderId: f }); setTok(null);
      loginRedirect();
    } } }, 'Guardar y conectar'),
    h('p', { class: 'note' }, 'Si ya tienes tu «enlace de configuración», solo ábrelo en este teléfono y todo se llena solo.'),
    h('button', { class: 'btn sec2', on: { click: () => { saveCfg({ clientId: 'demo', folderId: 'demo', demo: true, apiBase: location.origin + '/mock/drive/v3' }); location.reload(); } }, style: ST.cfg.allowDemo ? '' : 'display:none' }, 'Probar demo'));
}
// Pantalla para entrar a Google. Nunca se redirige sola: en iPhone eso sacaba de la app.
function viewLogin(msg) {
  const code = h('input', { type: 'text', placeholder: 'Pega aquí el código', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' });
  return h('div', { class: 'view' }, h('div', { class: 'top' }, h('div', { class: 'brand' }, h('img', { src: 'logo-marca.svg', alt: '' }), h('h1', {}, 'Mi Música')), ib('gear', () => go('/settings'), '', 'Ajustes')),
    h('p', { class: 'note' }, permanent() ? 'Entra con tu cuenta de Google una vez; después la sesión se mantiene abierta en este teléfono.' : 'Entra con tu cuenta de Google para cargar tu música.'),
    msg && h('p', { style: 'color:#ff8a80' }, msg),
    h('button', { class: 'btn', on: { click: reconnect } }, 'Entrar con Google'),
    permanent() && [
      h('div', { class: 'sec' }, h('h2', {}, '¿Google te dejó en Safari?')),
      h('p', { class: 'note' }, 'Si al terminar de entrar Google te mostró un código fuera de la app, cópialo, vuelve aquí y pégalo:'),
      h('label', { class: 'field' }, code),
      h('button', { class: 'btn sec2', on: { click: async () => { const c = code.value.trim(); if (!c) return toast('Pega el código primero'); try { toast('Conectando…'); await exchangeCode(c); boot(); } catch (e) { toast('Ese código no sirvió (' + e.message + '). Vuelve a entrar con Google.'); } } } }, 'Usar código')]);
}
// Google regresó a un navegador donde la app no estaba configurada (pasa en iPhone): mostrar el código.
function viewCodeOut(code) {
  const box = h('input', { type: 'text', value: code, readonly: true });
  return h('div', { class: 'view' }, h('div', { class: 'top' }, h('h1', {}, 'Ya casi')),
    h('p', { class: 'note' }, 'Google te regresó aquí, fuera de la app. Copia este código, abre Mi Música desde su ícono en la pantalla de inicio y pégalo en «¿Google te dejó en Safari?». El código sirve unos minutos.'),
    h('label', { class: 'field' }, box),
    h('button', { class: 'btn', on: { click: async () => { try { await navigator.clipboard.writeText(code); toast('Código copiado'); } catch { box.select(); toast('Selecciónalo y cópialo'); } } } }, 'Copiar código'));
}
const NEEDS = ['/', '/home', '/search', '/lib', '/dl'];
function render() {
  const raw = (location.hash.slice(1) || '/home'); const parts = raw.split('/').filter(Boolean).map(decodeURIComponent);
  const r = '/' + (parts[0] || 'home'); let v;
  if (LIB.codeOut) { main.replaceChildren(viewCodeOut(LIB.codeOut)); return; }
  if (!ST.cfg.folderId || !ST.cfg.clientId) { main.replaceChildren(viewSetup()); tabsUI(); syncUI(); return; }
  if (LIB.login && !LIB.songs.length && r !== '/settings') { main.replaceChildren(viewLogin(LIB.error)); tabsUI(); syncUI(); return; }
  const empty = !LIB.songs.length && r !== '/settings';
  if (empty) { v = h('div', { class: 'view' }, h('div', { class: 'top' }, h('h1', {}, 'Mi Música'), ib('gear', () => go('/settings'))), h('div', { class: 'empty' }, LIB.loading ? 'Cargando tu música desde Drive…' : (LIB.error || 'No hay canciones todavía.')), LIB.error ? h('button', { class: 'btn', on: { click: boot } }, 'Reintentar') : null); }
  else switch (r) {
    case '/search': v = viewSearch(); break;
    case '/lib': v = viewLib(); break;
    case '/dl': v = viewDl(); break;
    case '/artists': v = viewArtists(); break;
    case '/settings': v = viewSettings(); break;
    case '/queue': v = viewQueue(); break;
    case '/fav': v = collView({ title: 'Favoritas', kicker: 'Playlist', songs: LIB.songs.filter(s => ST.fav.has(s.k)), hue: 330, icon: 'heartf', empty: 'Toca el ♥ en el reproductor para guardar tus favoritas.' }); break;
    case '/all': v = collView({ title: 'Todas las canciones', songs: LIB.songs, hue: 210, icon: 'note' }); break;
    case '/new': v = collView({ title: 'Recién añadidas', songs: LIB.songs, sort: 'recent', hue: 30, icon: 'clock' }); break;
    case '/col': v = collView({ title: parts[1], kicker: 'Colección', songs: LIB.songs.filter(s => s.col === parts[1]), hue: hash(parts[1]) % 360, icon: 'note' }); break;
    case '/c': v = viewCategory(parts[1], parts[2]); break;
    case '/artist': v = collView({ title: parts[1], kicker: 'Artista', songs: LIB.songs.filter(s => s.a === parts[1]), subField: 'g', hue: hash(parts[1]) % 360, icon: 'user' }); break;
    case '/pl': v = viewPlaylist(parts[1]); break;
    case '/f': v = viewFolders(parts); break;
    default: v = viewHome();
  }
  main.replaceChildren(v); tabsUI(); syncUI();
}
let lastRoute = '';
function onRoute() { const k = location.hash; if (k !== lastRoute) { main.scrollTop = 0; } lastRoute = k; render(); }
function tabsUI() {
  const r = '/' + ((location.hash.slice(1) || '/home').split('/')[1] || 'home');
  const t = [['home', 'Inicio', '/home', ['/home']], ['search', 'Buscar', '/search', ['/search']], ['folder', 'Carpetas', '/f', ['/f']], ['lib', 'Tu biblioteca', '/lib', ['/lib', '/fav', '/pl', '/artists', '/all', '/artist']], ['dl', 'Descargas', '/dl', ['/dl']]];
  $('#tabs').replaceChildren(...t.map(([i, l, to, set]) => h('button', { class: set.includes(r) ? 'on' : '', on: { click: () => go(to) } }, ic(i), l)));
}

/* ---------- barra mini + pantalla completa ---------- */
function syncUI() {
  const s = cur(); const mini = $('#mini'); const now = $('#now');
  if (!s) { mini.classList.remove('show'); now.classList.remove('show'); return; }
  const playing = !AU.paused && !!AU.src;
  mini.classList.add('show');
  mini.style.background = `hsl(${hash(s.a) % 360} 30% 24%)`;
  mini.replaceChildren(cover(s), h('div', { class: 't', on: { click: openNow } }, h('b', {}, s.t), h('span', {}, s.a)),
    ib(ST.fav.has(s.k) ? 'heartf' : 'heart', () => toggleFav(s), ST.fav.has(s.k) ? 'fav' : ''), LOADING === s.k ? spinBtn() : ib(playing ? 'pause' : 'play', toggle, '', playing ? 'Pausa' : 'Reproducir'), h('div', { class: 'bar' }, h('i')));
  mini.querySelector('.fav') && (mini.querySelector('.fav').style.color = 'var(--g)');
  mini.querySelector('.cv').addEventListener('click', openNow);
  if (now.classList.contains('show')) drawNow();
  refreshMarks();
}
function openNow() { $('#now').classList.add('show'); drawNow(); history.pushState({ now: 1 }, ''); }
function closeNow() { $('#now').classList.remove('show'); }
addEventListener('popstate', () => { if ($('#now').classList.contains('show')) closeNow(); });
function drawNow() {
  const s = cur(); if (!s) return closeNow();
  const playing = !AU.paused && !!AU.src; const fav = ST.fav.has(s.k), off = ST.off.has(s.k);
  const d = AU.duration || s.d * 60 || 0;
  const seek = h('input', { type: 'range', min: 0, max: d || 0, step: 0.1, value: AU.currentTime || 0, 'aria-label': 'Posición', on: { input: e => { seeking = true; e.target.style.setProperty('--p', (100 * e.target.value / (e.target.max || 1)) + '%'); $('#now .t1').textContent = fmt(+e.target.value); }, change: e => { AU.currentTime = +e.target.value; seeking = false; } } });
  seek.style.setProperty('--p', d ? (100 * (AU.currentTime || 0) / d) + '%' : '0%');
  $('#now').style.background = `linear-gradient(hsl(${hash(s.a) % 360} 35% 30%),#121212 72%)`;
  $('#now').replaceChildren(
    h('div', { class: 'tp' }, ib('down', closeNow, '', 'Cerrar'), h('div', { style: 'text-align:center' }, h('small', {}, 'Reproduciendo desde'), h('div', { style: 'font-weight:700;font-size:13px' }, Q.ctx || 'Mi Música')), ib('more', () => songMenu(s), '', 'Más')),
    h('div', { class: 'cv art' }, ...[cover(s).childNodes].flatMap(n => [...n])),
    h('div', { class: 'ti' }, h('div', {}, h('h2', {}, s.t), h('p', {}, s.a)), ib(fav ? 'heartf' : 'heart', () => toggleFav(s), fav ? 'fav' : '', 'Favorita')),
    seek, h('div', { class: 'times' }, h('span', { class: 't1' }, fmt(AU.currentTime)), h('span', { class: 't2' }, fmt(d))),
    h('div', { class: 'ctl' }, ib('shuffle', toggleShuffle, ST.opt.shuffle ? 'on' : '', 'Aleatorio'), ib('prev', prev, '', 'Anterior'), LOADING === s.k ? spinBtn('big') : ib(playing ? 'pause' : 'play', toggle, 'big', playing ? 'Pausa' : 'Reproducir'), ib('next', () => next(), '', 'Siguiente'), ib(ST.opt.repeat === 2 ? 'repeat1' : 'repeat', cycleRepeat, ST.opt.repeat ? 'on' : '', 'Repetir')),
    h('div', { class: 'extra' },
      ib('moon', () => sheet({ title: 'Temporizador', items: [{ label: 'Apagado', fn: () => setSleep(0) }, ...[15, 30, 45, 60].map(m => ({ label: m + ' minutos', fn: () => setSleep(m) })), { label: 'Al terminar esta canción', fn: () => setSleep('end') }] }), sleepEnd ? 'on' : '', 'Temporizador'),
      h('button', { class: 'ib' + (ST.opt.speed !== 1 ? ' on' : ''), style: 'font-size:14px;font-weight:700', on: { click: () => sheet({ title: 'Velocidad', items: [0.75, 1, 1.25, 1.5, 2].map(v => ({ label: v + 'x', on: ST.opt.speed === v, fn: () => { ST.opt.speed = v; AU.playbackRate = v; saveOpt(); syncUI(); } })) }) } }, ST.opt.speed + 'x'),
      ib(off ? 'check' : 'dl', async () => { if (off) { await removeOffline(s); toast('Descarga eliminada'); } else { try { toast('Descargando…'); await saveOffline(s); toast('Lista para escuchar sin internet'); } catch (e) { toast('Falló la descarga'); } } syncUI(); }, off ? 'on' : '', 'Descargar'),
      ib('queue', () => { closeNow(); go('/queue'); }, '', 'Cola')),
    h('div', { class: 'dlst' }, off ? 'Descargada · se escucha sin internet' : ''));
}
document.addEventListener('keydown', e => {
  if (/INPUT|SELECT|TEXTAREA/.test((e.target || {}).tagName || '')) return;
  if (e.code === 'Space') { e.preventDefault(); toggle(); }
  else if (e.code === 'ArrowRight') AU.currentTime += e.shiftKey ? 30 : 5;
  else if (e.code === 'ArrowLeft') AU.currentTime -= e.shiftKey ? 30 : 5;
  else if (e.key === 'n') next(); else if (e.key === 'p') prev();
});

/* ---------- arranque ---------- */
async function boot() {
  LIB.error = ''; LIB.loading = true; LIB.login = false; LIB.codeOut = '';
  // 1. Enlace de configuración (#conf=…): llena todo sin escribir.
  const conf = location.hash.startsWith('#conf=') && readConf(location.hash.slice(6));
  if (conf) { saveCfg({ ...ST.cfg, clientId: conf.c, secret: conf.s || '', folderId: conf.f }); history.replaceState(null, '', location.pathname); toast('Configuración guardada en este teléfono'); }
  // 2. Si el iPhone borró localStorage, recuperar la copia de IndexedDB.
  if (!ST.cfg.clientId) { const c = await idb.kget('cfg').catch(() => null); if (c && c.clientId) { ST.cfg = c; LS.set('cfg', c); } }
  else idb.kput('cfg', ST.cfg).catch(() => {});
  if (!TOK) { const t = await idb.kget('auth').catch(() => null); if (t) { TOK = t; LS.set('tok', t); } }
  // 3. Regreso de Google.
  const sp = new URLSearchParams(location.search);
  if (sp.get('code') || sp.get('error')) {
    history.replaceState(null, '', location.pathname);
    if (sp.get('error')) LIB.error = 'Google rechazó el inicio de sesión (' + sp.get('error') + '). Revisa que tu cuenta esté como usuario de la app y que la URL esté autorizada.';
    else {
      const ver = LS.get('pkce', null) || await idb.kget('pkce').catch(() => null);
      if (!ST.cfg.clientId || !ST.cfg.secret || !ver) { LIB.codeOut = sp.get('code'); LIB.loading = false; render(); return; }
      try { await exchangeCode(sp.get('code')); } catch (e) { LIB.error = 'No se pudo completar el inicio de sesión: ' + e.message; }
    }
  }
  const hs = parseHashToken();
  if (hs && hs.tok) { setTok(hs.tok); history.replaceState(null, '', location.pathname); }
  else if (hs && hs.err && /required/.test(hs.err) && Date.now() - LS.get('quick_ts', 0) < 120000) { LS.del('quick_ts'); history.replaceState(null, '', location.pathname); return loginRedirect(); }
  else if (hs && hs.err) { history.replaceState(null, '', location.pathname); LIB.error = 'Google rechazó el inicio de sesión (' + hs.err + '). Revisa que tu cuenta esté como usuario de la app y que la URL esté autorizada.'; }
  try { (await idb.keys()).forEach(k => ST.off.add(k)); } catch { }
  if (ST.cfg.demo) TOK = { a: 'demo', exp: Date.now() + 36e5 };
  if (TOK) postSW({ auth: TOK });
  const haveSnap = loadSnapshot();
  if (haveSnap) { LIB.loading = false; restoreQ(); render(); }
  if (!ST.cfg.clientId || !ST.cfg.folderId) { LIB.loading = false; render(); return; }
  if (LIB.error) { LIB.loading = false; LIB.login = true; render(); return; }
  if (!navigator.onLine) { LIB.loading = false; if (!haveSnap) LIB.error = 'Sin conexión y sin copia guardada de tu biblioteca.'; render(); return; }
  render();
  try {
    if (!TOK || TOK.exp < Date.now() + 30000) {
      try { await refreshToken(); }
      catch { LIB.login = true; LIB.loading = false; render(); if (haveSnap) needLogin(); return; }
    }
    await loadFromDrive(); LIB.loading = false; if (!cur()) restoreQ(); render();
  } catch (e) {
    console.warn(e); LIB.loading = false;
    if (e.message === 'login') LIB.login = true;
    else if (!haveSnap) LIB.error = 'No se pudo cargar tu música: ' + e.message;
    render(); if (haveSnap && e.message !== 'login') toast('Usando la copia guardada de tu biblioteca');
  }
}
navigator.serviceWorker && navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.auth && e.data.auth.a) { TOK = e.data.auth; LS.set('tok', TOK); } });
navigator.serviceWorker && navigator.serviceWorker.addEventListener('controllerchange', () => { if (TOK) postSW({ auth: TOK }); });
addEventListener('hashchange', onRoute);
addEventListener('online', () => toast('Conexión recuperada'));
addEventListener('offline', () => toast('Sin conexión: solo se oyen las canciones descargadas'));
if (window.self !== window.top) {
  const r = parseHashToken();
  parent.postMessage(r && r.tok ? { oauth: 1, tok: r.tok } : { oauth: 1, err: (r && r.err) || 'sin token' }, location.origin);
} else {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  boot();
}
