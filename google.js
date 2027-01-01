// Penyimpanan lokal, sinkronisasi ke Google Drive, dan Google Calendar untuk app.js.
{
const LS = { get: (k) => { try { return JSON.parse(localStorage.getItem('planner.' + k)); } catch { return null; } },
  set: (k, v) => localStorage.setItem('planner.' + k, JSON.stringify(v)), del: (k) => localStorage.removeItem('planner.' + k) };
const CAL_SCOPE = 'https://www.googleapis.com/auth/calendar.events', DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata', FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const HERE = location.origin + location.pathname.replace(/index\.html$/, '');
const err = (code) => Object.assign(new Error(code), { code });

/* ---------- Masuk dengan Google (alihan halaman, tanpa pop-up) ---------- */
const valid = (ms = 3e4) => { const t = LS.get('token'); return t && t.exp - Date.now() > ms ? t.v : ''; };
let draft = () => ({});
const login = (silent) => {
  if (!PLANNER_CLIENT_ID) throw err('setup');
  const state = crypto.randomUUID();
  LS.set('auth', { state, silent: !!silent, hash: location.hash, draft: draft() });
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: PLANNER_CLIENT_ID, redirect_uri: HERE, response_type: 'token',
    scope: [CAL_SCOPE, DRIVE_SCOPE, ...(!silent || LS.get('files') ? [FILE_SCOPE] : [])].join(' '), state, ...(silent && { prompt: 'none' }), ...(LS.get('email') && { login_hint: LS.get('email') }) }));
};
let back = {}, loginError = '';
{ const p = new URLSearchParams(location.hash.slice(1)), a = LS.get('auth');
  if (p.has('state') && (p.has('access_token') || p.has('error'))) {
    LS.del('auth');
    history.replaceState(null, '', HERE + (a?.hash || ''));
    if (a && p.get('state') === a.state) {
      back = a.draft || {};
      if (p.has('access_token')) {
        if (!(p.get('scope') || '').split(' ').includes(CAL_SCOPE)) loginError = 'scope';
        else { LS.set('token', { v: p.get('access_token'), exp: Date.now() + Number(p.get('expires_in')) * 1000 }); LS.set('known', true); LS.set('files', p.get('scope').split(' ').includes(FILE_SCOPE)); }
      } else { loginError = a.silent ? 'login' : 'denied'; LS.set('known', false); }
    }
  }
}
// Perpanjang sesi diam-diam saat halaman dibuka, supaya tidak perlu masuk tiap jam.
const renew = () => { if (PLANNER_CLIENT_ID && LS.get('known') && !valid(6e5) && navigator.onLine && !loginError) { login(true); return true; } return false; };

const api = async (url, opt = {}) => {
  const token = valid(); if (!token) throw err(!PLANNER_CLIENT_ID ? 'setup' : loginError || 'login');
  let r; try { r = await fetch('https://www.googleapis.com/' + url, { ...opt, headers: { ...opt.headers, Authorization: 'Bearer ' + token, ...(opt.body && { 'Content-Type': 'application/json' }) } }); } catch { throw err('offline'); }
  if (r.ok) return r;
  if (r.status === 401) { LS.del('token'); throw err('login'); }
  const why = (await r.json().catch(() => null))?.error?.errors?.[0]?.reason || '';
  throw err(r.status === 429 || /rateLimit/i.test(why) ? 'rate_limited' : why === 'accessNotConfigured' ? 'api_off' : why === 'storageQuotaExceeded' ? 'drive_full' : /insufficient/i.test(why) ? 'scope' : r.status >= 500 ? 'server_unavailable' : r.status === 404 || r.status === 410 ? 'gone' : 'tool_error');
};

/* ---------- Google Calendar ---------- */
const EV = 'calendar/v3/calendars/primary/events', zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const at = (s, all) => all ? { date: s.slice(0, 10), dateTime: null, timeZone: null } : { dateTime: s, timeZone: zone, date: null };
const toEvent = (i) => ({ summary: i.summary, start: at(i.startTime, i.allDay), end: at(i.endTime, i.allDay), description: i.description, colorId: i.colorId,
  ...(i.availability && { transparency: i.availability === 'AVAILABILITY_FREE' ? 'transparent' : 'opaque' }),
  ...(i.overrideReminders ? { reminders: { useDefault: false, overrides: i.overrideReminders } } : 'useDefaultReminders' in i ? { reminders: { useDefault: i.useDefaultReminders } } : {}) });
const TOOLS = {
  list_events: async (i) => { const r = await (await api(EV + '?' + new URLSearchParams({ singleEvents: 'true', orderBy: 'startTime', maxResults: i.pageSize, timeMin: new Date(i.startTime).toISOString(), timeMax: new Date(i.endTime).toISOString(), ...(i.pageToken && { pageToken: i.pageToken }) }))).json();
    if (r.summary?.includes('@')) LS.set('email', r.summary);
    return { events: (r.items || []).map((e) => ({ ...e, eventType: (e.eventType || 'default').toUpperCase() })), nextPageToken: r.nextPageToken }; },
  create_event: async (i) => (await api(EV, { method: 'POST', body: JSON.stringify(toEvent(i)) })).json(),
  update_event: async (i) => (await api(EV + '/' + encodeURIComponent(i.eventId), { method: 'PATCH', body: JSON.stringify(toEvent(i)) })).json(),
  delete_event: async (i) => { try { await api(EV + '/' + encodeURIComponent(i.eventId), { method: 'DELETE' }); } catch (e) { if (e.code !== 'gone') throw e; } return {}; }
};
const mcp = { callTool: async (_, tool, input) => ({ payload: await TOOLS[tool](input) }) };

/* ---------- Bahan stase: berkas di folder "Planner PPDS" pada Google Drive, satu subfolder per stase ---------- */
const DIR = 'application/vnd.google-apps.folder', ROOT = 'Planner PPDS';
let dirs = [];
const files = {
  allowed: () => !!LS.get('files'),
  // Izin drive.file hanya memperlihatkan berkas yang dibuat lewat aplikasi ini.
  list: async () => {
    const all = []; let pageToken;
    do { const p = await (await api('drive/v3/files?' + new URLSearchParams({ q: 'trashed=false', pageSize: 1000, orderBy: 'name_natural', fields: 'nextPageToken,files(id,name,mimeType,size,webViewLink,parents)', ...(pageToken && { pageToken }) }))).json();
      all.push(...(p.files || [])); pageToken = p.nextPageToken; } while (pageToken);
    dirs = all.filter((f) => f.mimeType === DIR);
    return all.filter((f) => f.mimeType !== DIR).map((f) => ({ id: f.id, name: f.name, mime: f.mimeType || '', size: +f.size || 0, link: /^https:\/\//.test(f.webViewLink) ? f.webViewLink : '',
      stase: dirs.find((d) => d.id === f.parents?.[0] && d.name !== ROOT)?.name || 'Umum' }));
  },
  upload: async (file, stase, progress) => {
    const dir = async (name, parent) => { let d = dirs.find((x) => x.name === name && (!parent || x.parents?.[0] === parent));
      if (!d) { d = await (await api('drive/v3/files?fields=id,name,parents', { method: 'POST', body: JSON.stringify({ name, mimeType: DIR, ...(parent && { parents: [parent] }) }) })).json(); dirs.push(d); } return d.id; };
    const parent = await dir(stase, await dir(ROOT)), type = file.type || 'application/octet-stream';
    const r = await api('upload/drive/v3/files?uploadType=resumable&fields=id', { method: 'POST', headers: { 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': file.size }, body: JSON.stringify({ name: file.name, parents: [parent] }) });
    await new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open('PUT', r.headers.get('Location')); x.setRequestHeader('Content-Type', type);
      x.upload.onprogress = (e) => progress(e.loaded / (e.total || 1)); x.onload = () => x.status < 300 ? ok() : no(err(/storageQuota/.test(x.responseText) ? 'drive_full' : 'server_unavailable')); x.onerror = x.onabort = () => no(err('offline')); x.send(file); });
  },
  trash: (id) => api('drive/v3/files/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ trashed: true }) })
};

/* ---------- Data planner: localStorage dulu, lalu satu berkas di folder aplikasi Google Drive ---------- */
// Bentuk: { "<koleksi>/<id>": { t: waktu ubah, d: isi, atau null bila dihapus } }. Ubahan terakhir per isi yang menang.
let docs = LS.get('docs') || {};
const subs = [];
const snap = (c) => ({ docs: Object.keys(docs).filter((k) => docs[k].d && k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).map((k) => ({ id: k.slice(c.length + 1), exists: true, data: () => docs[k].d })), metadata: { fromCache: false } });
const fire = () => subs.forEach(([c, f]) => f(snap(c)));
const merge = (a, b) => { const out = { ...a }; for (const k in b) if (!out[k] || b[k].t > out[k].t) out[k] = b[k]; return out; };
const keep = (next) => { try { LS.set('docs', next); } catch { throw err('quota_exceeded'); } docs = next; };
const write = (k, d) => { keep({ ...merge(docs, LS.get('docs') || {}), [k]: { t: Math.max(Date.now(), (docs[k]?.t || 0) + 1), d } }); fire(); clearTimeout(timer); timer = setTimeout(sync, 1500); };
let timer, running = null, status = () => {};
const sync = () => running ||= (async () => {
  const sent = JSON.stringify(docs);
  try {
    const list = (await (await api('drive/v3/files?' + new URLSearchParams({ spaces: 'appDataFolder', q: "name='planner.json'", orderBy: 'createdTime', fields: 'files(id)' }))).json()).files;
    let id = list[0]?.id, text = '';
    if (id) text = await (await api(`drive/v3/files/${id}?alt=media`)).text();
    else id = (await (await api('drive/v3/files?fields=id', { method: 'POST', body: JSON.stringify({ name: 'planner.json', parents: ['appDataFolder'] }) })).json()).id;
    const old = Date.now() - 90 * 864e5, next = merge(docs, text ? JSON.parse(text) : {});
    for (const k in next) if (!next[k].d && next[k].t < old) delete next[k];
    const sorted = (o) => JSON.stringify(Object.entries(o).sort(([a], [b]) => a < b ? -1 : 1));
    if (sorted(next) !== sorted(docs)) { keep(next); fire(); }
    if (!text || sorted(next) !== sorted(JSON.parse(text))) await api(`upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', body: JSON.stringify(next) });
    status('');
    return true;
  } catch (e) { status(e.code || 'tool_error'); return false; }
  finally { running = null; if (JSON.stringify(docs) !== sent) { clearTimeout(timer); timer = setTimeout(sync, 1500); } }
})();
const db = { collection: (c) => ({
  doc: (id = crypto.randomUUID()) => { const k = c + '/' + id; return { id, set: async (d) => write(k, JSON.parse(JSON.stringify(d))), delete: async () => write(k, null),
    update: async (d) => { if (!docs[k]?.d) throw err('invalid_argument'); write(k, { ...docs[k].d, ...d }); } }; },
  onSnapshot: (f) => { subs.push([c, f]); queueMicrotask(() => f(snap(c))); } }) };
addEventListener('storage', (e) => { if (e.key === 'planner.docs') { docs = merge(docs, LS.get('docs') || {}); fire(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden && valid()) sync(); });
setInterval(() => { if (!document.hidden && valid()) sync(); }, 6e4);

window.claude = {
  use: async (n) => ({ db, mcp, user: { id: async () => 'me' } })[n] || null,
  hot: { snapshot: (f) => { draft = f; }, ready: (f) => f(back) },
  login: () => { loginError = ''; login(); }, renew, files, sync, valid, cache: LS,
  onStatus: (f) => { status = f; if (valid()) sync(); },
  logout: async () => { if (!(await sync())) return false; for (const k of ['token', 'known', 'email', 'docs', 'events', 'auth', 'files', 'bahan']) LS.del(k); location.replace(HERE); return true; }
};
renew();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
}
