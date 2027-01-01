{
const C = window.claude;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const ico = (n) => `<svg viewBox="0 0 512 512" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const tico = (n) => `<svg class="t" viewBox="0 0 24 24" aria-hidden="true"><use href="#t-${n}"/></svg>`;
const BLN = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const HR = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
const two = (n) => String(n).padStart(2, '0');
const iso = (d) => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
const hm = (d) => two(d.getHours()) + ':' + two(d.getMinutes());
const dt = (s, t) => { const [y, m, d] = s.split('-').map(Number), [h, n] = (t || '0:0').split(':').map(Number); return new Date(y, m - 1, d, h, n); };
const plus = (s, n) => { const d = dt(s); d.setDate(d.getDate() + n); return iso(d); };
const gap = (a, b) => Math.round((dt(b) - dt(a)) / 864e5);
const today = () => iso(new Date());
const short = (s) => dt(s).getDate() + ' ' + BLN[dt(s).getMonth()].slice(0, 3);
const long = (s) => HR[dt(s).getDay()] + ', ' + short(s) + (s.slice(0, 4) === today().slice(0, 4) ? '' : ' ' + s.slice(0, 4));
const jam = (t) => t.replace(':', '.');
const rel = (s) => { const n = gap(today(), s); return n === 0 ? 'Hari ini' : n === 1 ? 'Besok' : n < 0 ? 'Terlewat ' + -n + ' hari' : n < 7 ? n + ' hari lagi, ' + long(s) : long(s); };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const S = { tab: 'hari', drive: '', calErr: '', filter: 'semua', past: false, tasks: [], notes: [], events: [], db: 'wait', cal: 'wait', calAt: 0, popped: '', files: C.cache.get('bahan') || [], fs: 'wait', fAt: 0, up: [], open: null };
let db, mcp, tasksCol, notesCol, loading = null;
const mine = new Set(), syncing = new Set(), queues = {};
// Satu tulisan pada satu waktu untuk tiap dokumen.
const queue = (id, fn) => { const p = (queues[id] || Promise.resolve()).catch(() => {}).then(fn); queues[id] = p; return p; };

/* ---------- Google Calendar ---------- */
const CAL = 'Google Calendar', MARK = 'Planner-ID: ';
const PRE = { Stase: 'Stase: ', Substase: 'Substase: ', Kegiatan: 'Tugas: ', Acara: '' };
const from = () => plus(today(), -60), till = () => plus(today(), 300);
const CALERR = {
  setup: 'Google belum diatur untuk aplikasi ini. Langkahnya ada di README di GitHub.',
  login: 'Masuk dengan Google untuk memuat jadwal dan memasang pengingat.',
  denied: 'Google belum diizinkan. Masuk lagi untuk memuat jadwal dan memasang pengingat.',
  scope: 'Izin Google belum lengkap. Masuk lagi dan centang izin Calendar dan Drive.',
  api_off: 'Google Calendar API atau Google Drive API belum aktif di Google Cloud. Langkahnya ada di README.',
  rate_limited: 'Terlalu banyak permintaan ke Google. Tunggu sebentar.',
  server_unavailable: 'Google sedang tidak menjawab.',
  drive_full: 'Penyimpanan Google Drive Anda penuh.',
  offline: 'Tidak ada koneksi internet.'
};
const calMsg = (c) => CALERR[c === 'old' ? S.calErr : c] || 'Google Calendar tidak bisa dihubungi.';
const needLogin = (c) => ['login', 'denied', 'scope'].includes(c === 'old' ? S.calErr : c);
const call = async (tool, input) => (await mcp.callTool(CAL, tool, input)).payload;

const parse = (e) => {
  const day = !!e.start?.date, sum = e.summary || 'Tanpa judul', desc = e.description || '';
  const a = day ? null : new Date(e.start?.dateTime), b = day ? null : new Date(e.end?.dateTime);
  const type = Object.keys(PRE).find((k) => PRE[k] && sum.startsWith(PRE[k])) || 'Acara';
  const status = (desc.match(/^Status:\s*([^\n<]+)/m) || [])[1]?.trim() || '';
  const date = day ? e.start.date : iso(a);
  let end = day ? plus(e.end.date, -1) : iso(b); if (end < date) end = date;
  return { id: e.id, desc, type, title: sum.slice(PRE[type].length), date, end, all: day, time: day ? '' : hm(a), etime: day ? '' : hm(b), status,
    maybe: !!status && status !== 'Terjadwal', link: e.htmlLink, mark: (desc.match(/Planner-ID: ([\w-]+)/) || [])[1] || '',
    own: e.organizer?.self !== false && !(e.attendees || []).length && (!e.eventType || e.eventType === 'DEFAULT'), series: !!e.recurringEventId };
};
const usable = (e) => e && e.id && (e.start?.date || e.start?.dateTime) && e.end && e.status !== 'cancelled';

const loadCal = () => loading ||= (async () => {
  $('reload').classList.add('busy');
  try {
    const all = []; let pageToken;
    for (let i = 0; i < 8; i++) {
      const p = await call('list_events', { startTime: from() + 'T00:00:00', endTime: till() + 'T00:00:00', orderBy: 'startTime', pageSize: 250, ...(pageToken && { pageToken }) });
      if (!p || typeof p !== 'object') throw { code: 'upstream_error' };
      all.push(...(p.events || [])); pageToken = p.nextPageToken; if (!pageToken) break;
    }
    S.events = all.filter(usable).map(parse); S.cal = 'ok'; S.calAt = Date.now();
    try { C.cache.set('events', { at: S.calAt, list: S.events }); } catch { /* Salinan jadwal hanya untuk saat luring. */ }
  } catch (e) { S.calErr = S.cal = e?.code || 'tool_error'; const old = C.cache.get('events'); if (old) { S.cal = 'old'; S.calAt = old.at; S.events = old.list; } }
  finally { loading = null; $('reload').classList.remove('busy'); render(); }
  if (S.cal === 'ok') pending().forEach((t) => sync(t));
  return S.cal === 'ok';
})();

/* ---------- Pengingat tugas: satu acara pendek per tugas ---------- */
const due = (t) => dt(t.date, t.time || '07:00');
const sig = (t) => [t.date, t.time, t.remind, t.title].join('|');
const wants = (t) => t.remind !== 'none' && !t.done && due(t) - t.remind * 6e4 > Date.now();
const pending = () => S.tasks.filter((t) => wants(t) && t.synced !== sig(t) && !syncing.has(t.id));
const found = (t) => { const e = S.events.find((e) => e.mark === t.id || (t.eventId && e.id === t.eventId)); if (e) return e.id;
  const d = (t.synced || '').slice(0, 10); return t.eventId && (mine.has(t.eventId) || d < from() || d >= till()) ? t.eventId : ''; };
const stamp = (d) => iso(d) + 'T' + hm(d) + ':00';

const sync = (t, gone) => queue('cal-' + t.id, async () => {
  const now = S.tasks.find((x) => x.id === t.id); if (now) t = { ...t, eventId: now.eventId || '', synced: now.synced || '' };
  const want = !gone && wants(t); if (want ? t.synced === sig(t) : !t.eventId && !found(t)) return;
  if (!want && due(t) < Date.now()) return;
  syncing.add(t.id);
  try {
    if (S.cal !== 'ok' && !(await loadCal())) throw { code: S.cal };
    const id = found(t);
    if (want) {
      const d = due(t), body = { summary: 'Tenggat: ' + t.title, startTime: stamp(d), endTime: stamp(new Date(+d + 9e5)), overrideReminders: [{ method: 'popup', minutes: +t.remind }] };
      let eid = id;
      if (id) await call('update_event', { eventId: id, ...body });
      else {
        const p = await call('create_event', { ...body, description: 'Pengingat dari Planner PPDS\n' + MARK + t.id, availability: 'AVAILABILITY_FREE' });
        eid = p?.id || p?.event?.id;
        if (!eid && (await loadCal())) eid = found(t);
        if (!eid) throw { code: 'upstream_error' };
      }
      mine.add(eid); if (!S.events.some((e) => e.id === eid)) S.events.push({ id: eid, mark: t.id });
      await queue(t.id, () => tasksCol.doc(t.id).update({ eventId: eid, synced: sig(t) }));
    } else {
      if (id) { await call('delete_event', { eventId: id }); S.events = S.events.filter((e) => e.id !== id); mine.delete(id); }
      if (!gone) await queue(t.id, () => tasksCol.doc(t.id).update({ eventId: '', synced: '' }));
    }
  } catch (e) {
    // Hasil tulisan yang gagal tidak pasti: baca ulang kalender sebelum percobaan berikutnya.
    if (S.cal === 'ok') S.cal = 'stale';
    toast((want ? 'Tugas tersimpan, pengingat belum terpasang. ' : 'Pengingat di kalender belum terhapus. ') + calMsg(e?.code));
  } finally { syncing.delete(t.id); render(); }
});

/* ---------- Bahan stase di Google Drive ---------- */
let picking = 0, pickFor = '', upQ = Promise.resolve();
const uploading = () => S.up.some((u) => !u.err);
const loadFiles = async () => {
  if (!C.files.allowed()) { S.fs = 'izin'; return render(); }
  try { S.files = await C.files.list(); S.fs = 'ok'; S.fAt = Date.now(); try { C.cache.set('bahan', S.files); } catch { /* Salinan daftar hanya untuk saat luring. */ } }
  catch (e) { S.fs = e?.code || 'tool_error'; }
  render();
};
const upload = (list, stase) => {
  const jobs = list.map((file) => ({ id: crypto.randomUUID(), name: file.name, stase, pct: 0, err: '', file })); S.up = [...S.up.filter((u) => !u.err), ...jobs]; (S.open ||= new Set()).add(stase); render();
  for (const u of jobs) upQ = upQ.then(async () => {
    try { await C.files.upload(u.file, stase, (p) => { u.pct = Math.round(p * 100); const n = document.querySelector(`[data-up="${u.id}"]`); if (n) n.value = u.pct; });
      S.up = S.up.filter((x) => x !== u); await loadFiles(); if (!uploading()) toast(S.up.length ? 'Sebagian berkas gagal diunggah' : 'Bahan tersimpan di Google Drive'); }
    catch (e) { u.err = CALERR[e?.code] && !needLogin(e.code) ? CALERR[e.code] : needLogin(e?.code) ? 'Sesi Google habis. Masuk lagi, lalu unggah ulang.' : 'Gagal diunggah. Coba lagi.'; if (needLogin(e?.code)) S.fs = e.code; render(); }
  });
};
const pick = (stase) => { if (!C.valid(6e4)) return C.login(); pickFor = stase; picking = Date.now(); $('pick').click(); };
$('pick').oncancel = () => { picking = 0; };
$('pick').onchange = () => { picking = 0; const l = [...$('pick').files]; $('pick').value = ''; if (l.length) upload(l, pickFor); };
const removeFile = async (f) => { if (!(await ask(`"${f.name}" dipindahkan ke Sampah Google Drive.`, 'Hapus berkas'))) return;
  try { await C.files.trash(f.id); S.files = S.files.filter((x) => x.id !== f.id); render(); toast('Berkas dihapus'); loadFiles(); } catch (e) { toast('Berkas belum terhapus. ' + (CALERR[e?.code] || 'Google Drive tidak bisa dihubungi.')); } };
addEventListener('beforeunload', (e) => { if (uploading()) e.preventDefault(); });

/* ---------- Data tersimpan ---------- */
const saveTask = async (t) => { const { id, ...data } = t; await queue(id, () => tasksCol.doc(id).set(data)); sync(t); };
const dropTask = async (t) => { await queue(t.id, () => tasksCol.doc(t.id).delete()); sync(t, true); };
const fail = (e) => e?.code === 'quota_exceeded' ? 'Penyimpanan penuh. Hapus beberapa isi lama.' : 'Belum tersimpan. Periksa koneksi, lalu coba lagi.';
const toggle = (t) => { const n = { ...t, done: !t.done, doneAt: t.done ? '' : new Date().toISOString() }; S.popped = t.id;
  saveTask(n).then(() => toast(n.done ? 'Selesai' : 'Dibuka lagi', () => undo(t))).catch((e) => toast(fail(e))); };
// Nomor acara terbaru dipertahankan supaya pengingat tidak dobel saat diurungkan.
const undo = (t) => { const now = S.tasks.find((x) => x.id === t.id); saveTask({ ...t, eventId: now?.eventId || '', synced: now?.synced || '' }).catch((e) => toast(fail(e))); };
const removeTask = (t) => dropTask(t).then(() => toast('Tugas dihapus', () => undo(t))).catch((e) => toast(fail(e)));
const saveNote = (date, text) => queue('n' + date, () => text.trim() ? notesCol.doc(date).set({ text }) : notesCol.doc(date).delete());
const noteOf = (d) => S.notes.find((n) => n.id === d)?.text || '';

const start = async () => {
  const [d, u] = await Promise.all([claude.use('db'), claude.use('user')]);
  const uid = d && u ? await u.id() : null;
  db = d; tasksCol = db.collection('data/users/' + uid); notesCol = db.collection('data/users/' + uid + '/lists/notes');
  const slow = setTimeout(() => { if (S.db === 'wait') { S.db = 'slow'; render(); } }, 1e4), ready = {};
  const listen = (col, key) => col.onSnapshot((s) => {
    S[key] = s.docs.map((x) => ({ ...x.data(), id: x.id }));
    if (!s.metadata.fromCache) { ready[key] = 1; if (ready.tasks && ready.notes) { clearTimeout(slow); S.db = 'ok'; } }
    render();
  }, () => { clearTimeout(slow); S.db = 'lost'; render(); });
  listen(tasksCol, 'tasks'); listen(notesCol, 'notes');
};
const startCal = async () => { mcp = await claude.use('mcp'); loadCal(); loadFiles(); };

/* ---------- Impor tugas: { "tugas": [{ id, title, date, time, kind, remind }] } ---------- */
const readTasks = (text) => {
  let list; try { const d = JSON.parse(text); list = Array.isArray(d) ? d : d.tugas; } catch { throw 'Berkas ini bukan JSON yang utuh.'; }
  if (!Array.isArray(list) || !list.length) throw 'Tidak ada daftar tugas di berkas ini.';
  if (list.length > 500) throw 'Paling banyak 500 tugas dalam satu berkas.';
  const out = list.map((x, i) => {
    const t = { id: x?.id, title: typeof x?.title === 'string' ? x.title.trim() : '', date: x?.date, time: x?.time || '', kind: x?.kind || 'ppds', remind: String(x?.remind ?? 'none') };
    const bad = !/^[\w-]{1,80}$/.test(t.id) ? 'id' : !t.title || t.title.length > 200 ? 'title' : !/^\d{4}-\d\d-\d\d$/.test(t.date) || iso(dt(t.date)) !== t.date ? 'date' : t.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t.time) ? 'time'
      : !['ppds', 'pribadi'].includes(t.kind) ? 'kind' : !['none', '0', '60', '180', '1440'].includes(t.remind) ? 'remind' : '';
    if (bad) throw `Tugas nomor ${i + 1}: isian "${bad}" tidak sesuai. Belum ada yang diimpor.`;
    return { ...t, done: false, doneAt: '', eventId: '', synced: '' };
  });
  return [...new Map(out.map((t) => [t.id, t])).values()];
};
const importTasks = async (file) => {
  try {
    const all = readTasks(await file.text());
    // Samakan dengan Google Drive dulu, supaya tugas yang sudah dicentang di perangkat lain tidak tertimpa.
    if (!(await C.sync())) throw 'Data belum tersinkron dengan Google Drive. Periksa koneksi, lalu coba lagi.';
    const add = all.filter((t) => !S.tasks.some((x) => x.id === t.id)), skip = all.length - add.length;
    if (!add.length) return toast('Semua tugas di berkas ini sudah ada di planner.');
    if (!(await ask(`${add.length} tugas akan ditambahkan, ${short(add.reduce((m, t) => t.date < m ? t.date : m, '9999-12-31'))} sampai ${short(add.reduce((m, t) => t.date > m ? t.date : m, ''))}.` + (skip ? ` ${skip} tugas yang sudah ada tidak diubah.` : ''), 'Tambahkan', true))) return;
    for (const t of add) await saveTask(t);
    toast(add.length + ' tugas ditambahkan', () => add.forEach((t) => dropTask(S.tasks.find((x) => x.id === t.id) || t).catch((e) => toast(fail(e)))));
  } catch (e) { toast(typeof e === 'string' ? e : fail(e)); }
};
$('impor').oncancel = () => { picking = 0; };
$('impor').onchange = () => { picking = 0; const f = $('impor').files[0]; $('impor').value = ''; if (f) importTasks(f); };

/* ---------- Ikon sesuai isi: aturan pertama yang cocok dipakai ---------- */
const rules = (list) => list.map(([re, icon, color = '']) => [new RegExp('\\b(?:' + re + ')', 'i'), icon, color]);
const TOPIC = rules([
  ['belum ditentukan', 'help-circle'], ['ipd|penyakit dalam|interna', 'stethoscope', 'paru'], ['pulmo|paru|respir|spiro|ppok|asma|inhal|napas', 'lungs', 'paru'], ['kardio|cardio|jantung|chf|revask', 'heartbeat', 'jantung'],
  ['reuma|artritis|arthritis|lupus|gout', 'hand-stop', 'jantung'], ['geriatri|lansia', 'old', 'latihan'], ['neuro|saraf|stroke|parkinson|tbi|otak', 'brain'], ['spinal|sci\\b|medula', 'wheelchair', 'ujian'], ['muskulo|ortop|tulang|osteo|sendi|fraktur', 'bone', 'latihan'],
  ['pediatri|tumbuh kembang|cerebral palsy', 'horse-toy', 'latihan'], ['sport|cedera', 'ball-football', 'paru'], ['prostet|prostes|ortot|ortos|amput', 'shoe', 'latihan'], ['disfagia|menelan|wicara|afasia', 'message-language', 'ujian'], ['icu|kritis', 'activity', 'jantung'],
  ['bedah|luka', 'bandage', 'jantung'], ['radiolog|usg|rontgen|mri', 'scan', 'ujian'], ['emg|elektro', 'bolt', 'latihan'], ['rbm|komunitas|puskesmas', 'building-community', 'paru'], ['onko|kanker|paliatif', 'ribbon-health', 'jantung'], ['poli|rawat jalan|rs', 'building-hospital', 'ujian']]);
const ACT = rules([
  ['uji latih|treadmill|6mwt|ergo', 'run', 'latihan'], ['jurnal|journal|artikel', 'article', 'ujian'], ['chief|ketua', 'user-star', 'latihan'], ['logbook|log book', 'notebook', 'paru'], ['laporan|resume|status pasien', 'report-medical', 'jantung'], ['slide|ppt|presentasi|referat|kasus', 'presentation', 'latihan'],
  ['ujian|osce|kuis|pre-?test|post-?test|tentir', 'school', 'ujian'], ['belajar|baca|buku|materi|modul', 'books', 'ujian'], ['tesis|proposal|penelitian|riset', 'flask', 'paru'], ['jaga', 'moon-stars'], ['piket', 'id-badge-2', 'paru'], ['visite|ronde|bangsal', 'stethoscope', 'paru'],
  ['rapat|meeting|zoom|kuliah|webinar|seminar', 'users', 'ujian'], ['str\\b|sip\\b|sertifikat|ijazah|surat|dokumen|administrasi|daftar', 'certificate', 'latihan'], ['bayar|ukt\\b|transfer|tagihan|cicil|pajak', 'cash', 'paru'], ['belanja|beli', 'shopping-cart', 'latihan'], ['telepon|telp|hubungi|wa\\b', 'phone', 'paru'], ['email|kirim', 'send', 'ujian'],
  ['ulang tahun|ultah', 'cake', 'jantung'], ['keluarga|istri|suami|ibu|ayah|nikah', 'heart', 'jantung'], ['anak', 'mood-kid', 'latihan'], ['mobil\\b|motor|servis|bensin', 'car'], ['pulang|mudik|tiket|pesawat|kereta', 'plane', 'ujian'], ['olahraga|gym|lari|futsal|badminton|renang', 'barbell', 'latihan'], ['sholat|salat|ngaji|masjid|kajian', 'building-mosque', 'paru'],
  ['obat|kontrol|vaksin|gigi', 'pill', 'jantung'], ['makan|masak', 'tools-kitchen-2', 'latihan'], ['rumah|kos\\b|listrik', 'home']]);
const KIND = { Stase: ['building-hospital', ''], Substase: ['stethoscope', 'paru'], Kegiatan: ['clipboard-check', 'latihan'], Acara: ['calendar-event', 'ujian'], ppds: ['clipboard-text', ''], pribadi: ['user', 'jantung'], catatan: ['notes', 'jantung'] };
const tile = (text, kind) => { const [, icon, color] = (/tase$/.test(kind) ? [...TOPIC, ...ACT] : [...ACT, ...TOPIC]).find(([re]) => re.test(text)) || [0, ...KIND[kind]]; return `<span class="tile ${color}" aria-hidden="true">${tico(icon)}</span>`; };
const FILE = [[/pdf/, 'file-type-pdf', 'jantung'], [/presentation|powerpoint/, 'presentation', 'latihan'], [/word|document/, 'file-text', 'ujian'], [/sheet|excel|csv/, 'table', 'paru'], [/^image/, 'photo', ''], [/^video/, 'video', ''], [/^audio/, 'microphone', 'jantung'], [/zip|rar|compressed/, 'file-zip', 'latihan'], [/./, 'file', 'ujian'], [/^$/, 'file', 'ujian']];

/* ---------- Tampilan ---------- */
const taskRow = (t) => { const late = !t.done && t.date < today(), bad = wants(t) && t.synced !== sig(t) && !syncing.has(t.id);
  const meta = [t.done ? 'Selesai' : rel(t.date) + (t.time ? ', ' + jam(t.time) : ''), t.kind === 'pribadi' ? 'Pribadi' : 'PPDS'].join(' · ');
  return `<div class="row ${late ? 'late' : ''} ${t.done ? 'done' : ''}" data-k="${esc(t.id)}"><div class="main"><button class="tick ${S.popped === t.id ? 'pop' : ''}" data-do="toggle" data-id="${esc(t.id)}" aria-label="${t.done ? 'Batalkan selesai' : 'Tandai selesai'}: ${esc(t.title)}">${ico(t.done ? 'checkmark-circle' : 'ellipse-outline')}</button>${tile(t.title, t.kind)}<button class="body" data-do="task" data-id="${esc(t.id)}"><span class="ttl">${esc(t.title)}</span><span class="sub">${esc(meta)}</span></button>${t.remind !== 'none' && !t.done && !late ? `<span class="end" role="img" aria-label="${bad ? 'Pengingat belum terpasang' : 'Pengingat aktif'}">${ico(bad ? 'notifications-off-outline' : 'notifications')}</span>` : ''}</div><button class="del" data-do="deltask" data-id="${esc(t.id)}" aria-label="Hapus: ${esc(t.title)}">${ico('trash')}Hapus</button></div>`; };
const group = (name, rows, cls) => rows.length ? `<section data-k="g-${name}"><h2 class="${cls || ''}">${name}</h2><div class="list">${rows.join('')}</div></section>` : '';
const evRow = (e, noWhen) => { const now = e.date <= today() && e.end >= today(), n = gap(e.date, e.end) + 1;
  const when = (e.date === e.end ? short(e.date) : (e.date.slice(0, 7) === e.end.slice(0, 7) ? dt(e.date).getDate() : short(e.date)) + ' – ' + short(e.end));
  const time = e.all ? '' : jam(e.time) + (e.date === e.end ? '–' + jam(e.etime) : '');
  const meta = [noWhen ? e.type : when, time || (n === 1 ? '' : n % 7 ? n + ' hari' : n / 7 + ' minggu'), now && !noWhen ? 'Sekarang' : '', e.maybe ? e.status : ''].filter(Boolean).join(' · ');
  return `<button class="ev" data-k="${esc(e.id)}" data-do="event" data-id="${esc(e.id)}">${tile(e.title, e.type)}<span class="body"><span class="ttl">${esc(e.title)}</span><span class="sub ${now || e.maybe ? 'hot' : ''}">${esc(meta)}</span></span><span class="end">${ico('chevron-forward')}</span></button>`; };
const box = (msg, btn, act) => `<div class="note"><p>${esc(msg)}</p>${btn ? `<button data-do="${act}">${btn}</button>` : ''}</div>`;
const calOk = () => ['ok', 'stale', 'old'].includes(S.cal);
const calBox = () => S.cal === 'wait' ? '<p class="empty">Memuat Google Calendar…</p>' : ['ok', 'stale'].includes(S.cal) ? '' : box(calMsg(S.cal), needLogin(S.cal) ? 'Masuk dengan Google' : S.cal === 'setup' || S.calErr === 'setup' ? '' : 'Coba lagi', needLogin(S.cal) ? 'login' : 'reload');

const mb = (n) => n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
const bahan = (evs, T) => {
  const can = C.files.allowed() && !['izin', 'login', 'denied', 'scope'].includes(S.fs), G = new Map();
  for (const e of evs) { const n = e.title.replace(/\s*\([^)]*\)$/, ''); if (e.type.endsWith('tase') && e.end >= T && !/^belum ditentukan/i.test(n) && !G.has(n)) G.set(n, e); }
  // Stase yang sedang berjalan terbuka sejak awal, begitu jadwal sudah dimuat.
  if (!S.open && G.size) S.open = new Set([...G].filter(([, e]) => e.date <= T).map(([n]) => n).slice(0, 1));
  const opened = S.open || new Set();
  for (const f of [...S.files, ...S.up]) if (f.stase !== 'Umum' && !G.has(f.stase)) G.set(f.stase, null);
  G.set('Umum', null);
  const fileRow = (f) => { const [, icon, color] = FILE.find(([re]) => re.test(f.mime));
    return `<div class="ev file" data-k="${esc(f.id)}"><a class="body" ${f.link ? `href="${esc(f.link)}" target="_blank" rel="noopener"` : ''}><span class="tile ${color}" aria-hidden="true">${tico(icon)}</span><span><span class="ttl">${esc(f.name)}</span>${f.size ? `<span class="sub">${mb(f.size)}</span>` : ''}</span></a>${can ? `<button class="x" data-do="delfile" data-id="${esc(f.id)}" aria-label="Hapus berkas: ${esc(f.name)}">${ico('trash')}</button>` : ''}</div>`; };
  const upRow = (u) => `<div class="ev file"><span class="tile" aria-hidden="true">${tico('upload')}</span><span class="body"><span class="ttl">${esc(u.name)}</span>${u.err ? `<span class="sub bad">${esc(u.err)}</span>` : `<progress data-up="${u.id}" max="100" value="${u.pct}" aria-label="Mengunggah ${esc(u.name)}"></progress>`}</span></div>`;
  const msg = S.fs === 'izin' ? box('Simpan bahan persiapan tiap stase di Google Drive Anda. Izinkan sekali, lalu Anda bisa mengunggah PDF, slide, atau foto.', 'Izinkan Google Drive', 'login')
    : needLogin(S.fs) ? box('Masuk dengan Google untuk mengunggah dan memuat bahan stase.', 'Masuk dengan Google', 'login') : ['ok', 'wait'].includes(S.fs) ? '' : box(CALERR[S.fs] || 'Google Drive tidak bisa dihubungi.', 'Coba lagi', 'files');
  return msg + (uploading() ? '<p class="foot">Biarkan aplikasi terbuka sampai unggahan selesai.</p>' : '') + '<div class="list">' + [...G].map(([n, e]) => {
    const F = S.files.filter((f) => f.stase === n), U = S.up.filter((u) => u.stase === n), open = opened.has(n);
    const meta = [F.length ? F.length + ' berkas' : 'Belum ada bahan', !e ? '' : e.date <= T ? 'Sekarang' : 'mulai ' + short(e.date)].filter(Boolean).join(' · ');
    return `<div class="fold"><button class="ev" data-do="fold" data-id="${esc(n)}" aria-expanded="${open}">${n === 'Umum' ? `<span class="tile ujian" aria-hidden="true">${tico('folder')}</span>` : tile(n, e?.type || 'Stase')}<span class="body"><span class="ttl">${esc(n)}</span><span class="sub ${e && e.date <= T ? 'hot' : ''}">${esc(meta)}</span></span><span class="end">${ico('chevron-forward')}</span></button>${open ? F.map(fileRow).join('') + U.map(upRow).join('') + (can ? `<button class="ev file up" data-do="pick" data-id="${esc(n)}">${tico('upload')}Unggah bahan</button>` : '') : ''}</div>`; }).join('')
    + '</div><p class="foot">Tersimpan di folder Planner PPDS di Google Drive Anda. Jangan unggah berkas yang memuat identitas pasien.</p>';
};

// Ganti isi, lalu gerakkan baris dari posisi lamanya.
const paint = (el, html) => {
  if (el._h === html) return; el._h = html;
  const old = new Map(); if (el.childElementCount && !calm.matches && el.offsetParent) for (const n of el.querySelectorAll('[data-k]')) old.set(n.dataset.k, n.getBoundingClientRect().top);
  const act = document.activeElement, back = el.contains(act) && act.dataset.id ? [act.dataset.do, act.dataset.id] : null;
  el.innerHTML = html;
  if (back) for (const n of el.querySelectorAll(`[data-do="${back[0]}"]`)) if (n.dataset.id === back[1]) { n.focus({ preventScroll: true }); break; }
  if (!old.size) return;
  for (const n of el.querySelectorAll('.row[data-k],.ev[data-k]')) { const o = old.get(n.dataset.k), y = n.getBoundingClientRect().top;
    if (o === undefined) n.animate([{ opacity: 0 }, { opacity: 1 }], 250); else if (Math.abs(o - y) > 1) n.animate([{ transform: `translateY(${o - y}px)` }, { transform: 'none' }], { duration: 450, easing: 'cubic-bezier(.32,.72,0,1)' }); }
};

const render = () => {
  const T = today(), by = (a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99'));
  const tasks = [...S.tasks].sort(by), open = tasks.filter((t) => !t.done);
  const evs = S.events.filter((e) => !e.mark).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || b.end.localeCompare(a.end));
  const late = (t) => t.date < T, soon = (t) => t.date > T && gap(T, t.date) < 7;
  $('t-hari').textContent = HR[dt(T).getDay()] + ', ' + dt(T).getDate() + ' ' + BLN[dt(T).getMonth()];

  const P = pending().length;
  paint($('warn'), ({ slow: box('Data belum bisa dimuat. Periksa koneksi internet.'), lost: box('Sambungan ke penyimpanan terputus. Tutup lalu buka lagi halaman ini.') }[S.db] || '') + (S.drive && !needLogin(S.drive) && S.drive !== 'setup' ? box('Tugas dan catatan baru tersimpan di perangkat ini, belum tersinkron. ' + (CALERR[S.drive] || 'Google Drive tidak bisa dihubungi.')) : '') + (P && ['ok', 'stale'].includes(S.cal) ? box(P + ' pengingat belum terpasang di Google Calendar.', 'Pasang sekarang', 'retry') : ''));

  const st = evs.find((e) => e.type === 'Stase' && e.date <= T && e.end >= T), sub = evs.find((e) => e.type === 'Substase' && e.date <= T && e.end >= T);
  const nx = evs.find((e) => (e.type === 'Stase' || e.type === 'Substase') && e.date > T);
  const nextLine = nx ? `Berikutnya ${esc(nx.title)}, ${gap(T, nx.date) < 7 ? (gap(T, nx.date) === 1 ? 'besok' : gap(T, nx.date) + ' hari lagi') : short(nx.date)}` : '';
  let card = calBox();
  if (calOk()) {
    const len = st && gap(st.date, st.end) + 1, day = st && gap(st.date, T) + 1;
    card += st || nx ? `<button class="stase-card" data-do="tojadwal"><span class="txt">${st ? `<span class="name">${esc(st.title)}</span><span class="day">Hari ${day} dari ${len}</span>` : '<span class="name">Belum ada stase berjalan</span>'}<span class="info">${sub ? esc(sub.title) + ' sampai ' + short(sub.end) + '<br>' : ''}${nextLine}</span></span>${st ? `<span class="ring" aria-hidden="true"><svg viewBox="0 0 76 76"><circle cx="38" cy="38" r="32"/><circle class="arc" cx="38" cy="38" r="32" pathLength="100" stroke-dasharray="${day / len * 100} 100"/></svg>${Math.round(day / len * 100)}%</span>` : ''}</button>` : '<p class="empty">Belum ada stase di Google Calendar. Tekan + lalu pilih Jadwal.</p>';
  }
  paint($('card'), card);

  const evToday = evs.filter((e) => e.date <= T && e.end >= T && e.type !== 'Stase' && e.type !== 'Substase');
  const dayHtml = group('Terlewat', open.filter(late).map(taskRow), 'late') + group('Hari ini', open.filter((t) => t.date === T).map(taskRow)) + group('Jadwal hari ini', evToday.map((e) => evRow(e, true))) + group('Tenggat berikutnya', open.filter(soon).map(taskRow));
  paint($('l-hari'), dayHtml || (S.db === 'ok' ? `<h2>Hari ini</h2><p class="empty">${S.tasks.length ? 'Tidak ada tenggat sampai seminggu ke depan.' : 'Belum ada tugas. Tekan + untuk menambah tenggat pertama.'}</p>` : S.db === 'wait' ? '<h2>Hari ini</h2><p class="empty">Memuat tugas…</p>' : ''));

  const pick = (t) => S.filter === 'semua' || t.kind === S.filter, F = open.filter(pick);
  const done = tasks.filter((t) => t.done && pick(t)).sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt))).slice(0, 30);
  paint($('l-tugas'), group('Terlewat', F.filter(late).map(taskRow), 'late') + group('Hari ini', F.filter((t) => t.date === T).map(taskRow)) + group('7 hari ke depan', F.filter(soon).map(taskRow)) + group('Nanti', F.filter((t) => gap(T, t.date) >= 7).map(taskRow)) + group('Selesai', done.map(taskRow))
    || (S.db === 'ok' ? '<p class="empty" style="margin-top:20px">Belum ada tugas di daftar ini.</p>' : S.db === 'wait' ? '<p class="empty" style="margin-top:20px">Memuat tugas…</p>' : ''));
  S.popped = '';

  let j = calBox();
  if (calOk()) {
    const stases = evs.filter((e) => e.type === 'Stase'), old = evs.filter((e) => e.end < T).length, months = new Map();
    for (const e of evs) { if (!S.past && e.end < T) continue; const k = BLN[+e.date.slice(5, 7) - 1] + (e.date.slice(0, 4) === T.slice(0, 4) ? '' : ' ' + e.date.slice(0, 4)); months.set(k, [...(months.get(k) || []), evRow(e)]); }
    j += (stases.length ? `<div class="strip" role="img" aria-label="Urutan stase">${stases.map((e) => `<span class="${e === st ? 'now' : e.maybe ? 'maybe' : ''} ${e.end < T ? 'past' : ''}" style="flex:${gap(e.date, e.end) + 1} 1 0"></span>`).join('')}</div><div class="ends"><span>${short(stases[0].date)}</span><span>${stases.some((e) => e.maybe) ? 'Warna pucat: belum pasti' : ''}</span><span>${short(stases[stases.length - 1].end)}</span></div>` : '')
      + '<div class="cols">' + [...months].map(([k, v]) => group(k, v)).join('') + '</div>' + (months.size ? '' : '<p class="empty">Tidak ada jadwal mendatang. Tekan + untuk menambah.</p>')
      + (old ? `<button class="link" data-do="past">${S.past ? 'Sembunyikan yang sudah lewat' : 'Tampilkan yang sudah lewat (' + old + ')'}</button>` : '')
      + `<p class="foot">Dari Google Calendar, diperbarui ${iso(new Date(S.calAt)) === T ? '' : short(iso(new Date(S.calAt))) + ', '}${jam(hm(new Date(S.calAt)))}.</p>` + (C.valid() ? '<button class="link" data-do="logout">Keluar dari Google</button>' : '');
  }
  paint($('l-jadwal'), j);

  const q = $('q').value.trim().toLowerCase(), N = S.notes.filter((n) => String(n.text).toLowerCase().includes(q)).sort((a, b) => b.id.localeCompare(a.id));
  paint($('l-catatan'), N.length ? `<div class="list">${N.map((n) => `<button class="ev" data-k="${esc(n.id)}" data-do="note" data-id="${esc(n.id)}">${tile(n.text, 'catatan')}<span class="body"><span class="ttl">${esc(long(n.id))}</span><span class="sub">${esc(n.text.length > 160 ? n.text.slice(0, 160) + '…' : n.text)}</span></span><span class="end">${ico('chevron-forward')}</span></button>`).join('')}</div>` : S.db === 'wait' ? '<p class="empty">Memuat catatan…</p>' : S.db === 'ok' ? `<p class="empty">${q ? 'Tidak ada catatan yang cocok.' : 'Belum ada catatan. Tulis di Hari ini atau tekan +.'}</p>` : '');

  if (S.tab === 'bahan') paint($('l-bahan'), bahan(evs, T));

  const ta = $('today'); ta.disabled = S.db !== 'ok';
  if (S.db === 'ok' && !noteTimer && document.activeElement !== ta) { noteDay = T; if (ta.value !== noteOf(T)) ta.value = noteOf(T); }
};

/* ---------- Catatan hari ini: simpan otomatis ---------- */
let noteTimer = 0, noteDay = today();
const flush = () => { if (!noteTimer) return; clearTimeout(noteTimer); noteTimer = 0;
  return saveNote(noteDay, $('today').value).then(() => { $('saved').textContent = 'Tersimpan'; }).catch((e) => { $('saved').textContent = fail(e); noteTimer = setTimeout(flush, 8e3); }); };
$('today').addEventListener('input', () => { clearTimeout(noteTimer); $('saved').textContent = 'Menyimpan…'; noteTimer = setTimeout(flush, 800); });
$('today').addEventListener('blur', () => { flush(); render(); });

/* ---------- Kontrol bersegmen ---------- */
const seg = (el, opts, val, pick) => {
  if (!el.firstChild) { el.innerHTML = '<i></i>' + opts.map(([v, n]) => `<button type="button" data-v="${v}">${n}</button>`).join(''); el.firstChild.style.width = `calc((100% - 6px) / ${opts.length})`; el.onclick = (e) => { const b = e.target.closest('button'); if (b) pick(b.dataset.v); }; }
  el.firstChild.style.transform = `translateX(${opts.findIndex((o) => o[0] === val) * 100}%)`;
  for (const b of el.querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.v === val);
};
const setFilter = (v) => { S.filter = v; seg($('filter'), [['semua', 'Semua'], ['ppds', 'PPDS'], ['pribadi', 'Pribadi']], v, setFilter); render(); };

/* ---------- Lembar tambah dan ubah ---------- */
const sheet = $('sheet'), FIELDS = ['t-title', 't-date', 't-time', 't-remind', 'e-title', 'e-type', 'e-maybe', 'e-all', 'e-date', 'e-time', 'e-end', 'e-etime', 'n-date', 'ntext'];
let cur = null, clean = '';
const val = (id) => $(id).type === 'checkbox' ? $(id).checked : $(id).value;
const put = (o) => { for (const k in o) if ($(k).type === 'checkbox') $(k).checked = o[k]; else $(k).value = o[k]; };
const grab = () => Object.fromEntries(FIELDS.map((k) => [k, val(k)]));
const setKind = (k) => { cur.kind = k; seg($('kind'), [['ppds', 'Tugas'], ['pribadi', 'Pribadi'], ['jadwal', 'Jadwal'], ['catatan', 'Catatan']], k, setKind);
  const task = k === 'ppds' || k === 'pribadi'; $('g-task').hidden = !task; $('g-event').hidden = k !== 'jadwal'; $('g-note').hidden = k !== 'catatan'; $('s-err').textContent = ''; times(); if (k === 'catatan' && !$('ntext').value) { $('ntext').value = noteOf(val('n-date')); } };
const times = () => { for (const n of document.querySelectorAll('[data-time]')) n.hidden = val('e-all'); };
$('e-all').onchange = times;
$('e-type').onchange = () => { if (!cur.item) { $('e-all').checked = val('e-type') !== 'Acara'; times(); } };
let lastStart = '';
$('e-date').onchange = () => { const a = val('e-date'); if (a && lastStart && val('e-end')) $('e-end').value = plus(a, Math.max(0, gap(lastStart, val('e-end')))); if (a) lastStart = a; };
// Saat tanggal diganti pada catatan baru, tampilkan isi hari itu bila kolomnya belum ditulisi.
let loaded = '';
$('n-date').onchange = () => { if ($('ntext').value === loaded) $('ntext').value = loaded = noteOf(val('n-date')); };

const openSheet = (kind, item, fields) => {
  flush(); const T = today(); cur = { kind, item };
  put({ 't-title': '', 't-date': T, 't-time': '', 't-remind': '60', 'e-title': '', 'e-type': 'Kegiatan', 'e-maybe': false, 'e-all': true, 'e-date': T, 'e-time': '08:00', 'e-end': T, 'e-etime': '09:00', 'n-date': T, ntext: '', ...fields });
  lastStart = val('e-date'); $('kind').hidden = !!item && kind !== 'ppds' && kind !== 'pribadi'; $('kind').style.pointerEvents = ''; setKind(kind); loaded = val('ntext');
  for (const b of $('kind').querySelectorAll('button')) b.disabled = !!item && !['ppds', 'pribadi'].includes(b.dataset.v);
  $('n-date').disabled = !!item; $('s-title').textContent = item ? { jadwal: 'Ubah jadwal', catatan: 'Ubah catatan' }[kind] || 'Ubah tugas' : 'Tambah';
  $('g-del').hidden = !item; $('s-del').textContent = { jadwal: 'Hapus jadwal', catatan: 'Hapus catatan' }[kind] || 'Hapus tugas';
  clean = JSON.stringify([cur.kind, grab()]); busy(false); sheet.classList.remove('out'); sheet.style.transform = ''; sheet.showModal(); $('app').classList.add('back'); $('form').scrollTop = 0;
  (item ? $('s-title') : $(kind === 'jadwal' ? 'e-title' : kind === 'catatan' ? 'ntext' : 't-title')).focus?.();
};
const shut = (d) => new Promise((r) => { d.classList.add('out'); setTimeout(() => { d.close(); d.classList.remove('out'); r(); }, calm.matches ? 0 : 300); });
const closeSheet = () => { cur = null; $('app').classList.remove('back'); return shut(sheet); };
const dirty = () => cur && JSON.stringify([cur.kind, grab()]) !== clean;
const tryClose = async () => { if (!cur || cur.busy) return; if (!dirty() || (await ask('Perubahan belum disimpan.', 'Buang perubahan'))) closeSheet(); };
const busy = (b) => { if (cur) cur.busy = b; $('s-save').disabled = b; $('s-save').textContent = b ? 'Menyimpan…' : 'Simpan'; $('s-del').disabled = b; };
const ask = (text, yes, ok) => new Promise((r) => { const d = $('ask'); $('ask-t').textContent = text; $('ask-yes').textContent = yes; $('ask-yes').className = ok ? 'ok' : ''; const end = (v) => shut(d).then(() => r(v)); $('ask-yes').onclick = () => end(true); $('ask-no').onclick = () => end(false); d.oncancel = (e) => { e.preventDefault(); end(false); }; d.onclick = (e) => { if (e.target === d) end(false); }; d.showModal(); });
$('s-cancel').onclick = tryClose; sheet.oncancel = (e) => { e.preventDefault(); tryClose(); }; sheet.onclick = (e) => { const r = sheet.getBoundingClientRect(); if (e.target === sheet && (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right)) tryClose(); };
{ const g = sheet.querySelector('.grab'); let y0 = null, t0 = 0;
  g.onpointerdown = (e) => { if (e.target.closest('button')) return; y0 = e.clientY; t0 = e.timeStamp; g.setPointerCapture(e.pointerId); sheet.style.transition = 'none'; };
  g.onpointermove = (e) => { if (y0 !== null) sheet.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; };
  g.onpointerup = g.onpointercancel = (e) => { if (y0 === null) return; const d = e.clientY - y0, v = d / (e.timeStamp - t0 || 1); y0 = null; sheet.style.transition = ''; sheet.style.transform = ''; if (e.type === 'pointerup' && (d > 140 || (d > 30 && v > .6))) tryClose(); }; }

const check = () => {
  if (cur.kind === 'catatan') return !val('n-date') ? 'Pilih tanggal catatan.' : !val('ntext').trim() ? 'Isi catatannya dulu.' : '';
  if (cur.kind === 'jadwal') { const a = val('e-date'), b = val('e-end'), all = val('e-all');
    return !val('e-title').trim() ? 'Isi nama kegiatannya dulu.' : !a || !b ? 'Pilih tanggal mulai dan selesai.' : !all && (!val('e-time') || !val('e-etime')) ? 'Isi jam mulai dan selesai.' : (all ? b < a : b + val('e-etime') <= a + val('e-time')) ? 'Waktu selesai harus sesudah waktu mulai.' : ''; }
  return !val('t-title').trim() ? 'Isi nama tugasnya dulu.' : !val('t-date') ? 'Pilih tanggal tenggat.' : '';
};
const saveEvent = async (old) => {
  const type = val('e-type'), all = val('e-all'), maybe = val('e-maybe'), a = val('e-date'), b = val('e-end');
  const body = { summary: PRE[type] + val('e-title').trim(), startTime: a + 'T' + (all ? '00:00' : val('e-time')) + ':00', endTime: (all ? plus(b, 1) : b) + 'T' + (all ? '00:00' : val('e-etime')) + ':00', allDay: all };
  if (!old) return call('create_event', { ...body, description: 'Status: ' + (maybe ? 'Belum pasti' : 'Terjadwal') + '\nDibuat dari Planner PPDS', useDefaultReminders: !all, ...(type !== 'Acara' && { colorId: { Stase: '9', Substase: '7', Kegiatan: '6' }[type] }), ...(type.endsWith('tase') || all && a !== b ? { availability: 'AVAILABILITY_FREE' } : {}) });
  if (maybe !== old.maybe) { const line = 'Status: ' + (maybe ? 'Belum pasti' : 'Terjadwal'); body.description = old.status ? old.desc.replace(/^Status:[^\n<]*/m, () => line) : (old.desc ? old.desc + '\n' : '') + line; }
  return call('update_event', { eventId: old.id, ...body });
};
$('form').onsubmit = async (e) => {
  e.preventDefault(); if (!cur || cur.busy) return; const { kind, item } = cur, err = check(); $('s-err').textContent = err; if (err) return;
  if (kind !== 'jadwal' && S.db !== 'ok') { $('s-err').textContent = 'Penyimpanan belum siap. Tunggu sebentar, lalu coba lagi.'; return; }
  busy(true);
  try {
    // Sesi habis: masuk lagi, lalu lembar ini dibuka kembali dengan isian yang sama.
    if (kind === 'jadwal' && !C.valid()) { cur.busy = false; C.login(); return; }
    if (kind === 'jadwal') await saveEvent(item);
    else if (kind === 'catatan') { const d = val('n-date'), t = val('ntext'), had = noteOf(d); await saveNote(d, item || !had || loaded === had ? t : had + '\n' + t); }
    else await saveTask({ done: false, doneAt: '', eventId: '', synced: '', ...(item && S.tasks.find((x) => x.id === item.id) || item), id: item?.id || tasksCol.doc().id, kind, title: val('t-title').trim(), date: val('t-date'), time: val('t-time'), remind: val('t-remind') });
    closeSheet(); toast('Tersimpan'); if (kind === 'jadwal') loadCal();
  } catch (x) {
    busy(false);
    if (kind !== 'jadwal') $('s-err').textContent = fail(x);
    else { const unsure = ['server_unavailable', 'offline'].includes(x?.code); $('s-err').textContent = calMsg(x?.code) + (unsure ? ' Jadwal mungkin sudah tersimpan. Periksa tab Jadwal sebelum mencoba lagi.' : ''); loadCal(); }
  }
};
$('s-del').onclick = async () => {
  const { kind, item } = cur;
  if (kind === 'jadwal') { if (!(await ask(`"${item.title}" juga akan dihapus dari Google Calendar.` + (item.series ? ' Hanya untuk tanggal ini.' : ''), 'Hapus jadwal'))) return; busy(true);
    try { await call('delete_event', { eventId: item.id }); S.events = S.events.filter((e) => e.id !== item.id); render(); closeSheet(); toast('Jadwal dihapus'); } catch (x) { busy(false); $('s-err').textContent = calMsg(x?.code) + ' Jadwal belum terhapus.'; loadCal(); } return; }
  closeSheet();
  if (kind === 'catatan') saveNote(item.id, '').then(() => toast('Catatan dihapus', () => saveNote(item.id, item.text).catch((e) => toast(fail(e))))).catch((e) => toast(fail(e)));
  else removeTask(S.tasks.find((t) => t.id === item.id) || item);
};

/* ---------- Pemberitahuan singkat ---------- */
let toastTimer;
const toast = (msg, back) => { const t = $('toast'), b = t.querySelector('button'); t.firstChild.textContent = msg; b.hidden = !back; b.onclick = () => { t.classList.remove('show'); back?.(); }; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), back || msg.length > 40 ? 6000 : 2200); };

/* ---------- Navigasi dan ketukan ---------- */
const HASH = { hari: 'hari-ini', tugas: 'tugas', jadwal: 'jadwal', bahan: 'bahan', catatan: 'catatan' };
const show = (tab) => { const same = S.tab === tab; S.tab = tab;
  for (const k in HASH) { const v = $('v-' + k); v.hidden = k !== tab; if (k === tab && !same) { v.classList.remove('in'); void v.offsetWidth; v.classList.add('in'); } }
  for (const b of document.querySelectorAll('[data-tab]')) b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); render(); if (tab === 'bahan' && !same && mcp && Date.now() - S.fAt > 6e4) loadFiles(); };
const route = () => show(Object.keys(HASH).find((k) => '#' + HASH[k] === location.hash) || 'hari');
addEventListener('hashchange', route);
document.querySelector('.tabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; if (b.dataset.tab === S.tab) $('v-' + S.tab).scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); else location.hash = HASH[b.dataset.tab]; };
$('add').onclick = () => openSheet({ jadwal: 'jadwal', catatan: 'catatan' }[S.tab] || (S.filter === 'pribadi' && S.tab === 'tugas' ? 'pribadi' : 'ppds'));
$('reload').onclick = () => loadCal(); $('q').oninput = render;
for (const v of document.querySelectorAll('.view')) { const n = v.querySelector('.nav'); v.addEventListener('scroll', () => n.classList.toggle('stuck', v.scrollTop > 36), { passive: true }); }
const openTask = (t) => openSheet(t.kind, t, { 't-title': t.title, 't-date': t.date, 't-time': t.time, 't-remind': t.remind });
const openEvent = async (e) => { if (!e.own) { toast('Acara ini dibuat orang lain atau punya peserta. Ubah di Google Calendar.'); return; }
  openSheet('jadwal', e, { 'e-title': e.title, 'e-type': e.type, 'e-maybe': e.maybe, 'e-all': e.all, 'e-date': e.date, 'e-end': e.end, 'e-time': e.time || '08:00', 'e-etime': e.etime || '09:00' }); };
document.querySelector('main').addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]'); if (!b) return; const id = b.dataset.id, t = S.tasks.find((x) => x.id === id);
  ({ toggle: () => t && toggle(t), task: () => t && openTask(t), deltask: () => t && removeTask(t), event: () => { const v = S.events.find((x) => x.id === id); v && openEvent(v); },
    note: () => openSheet('catatan', { id, text: noteOf(id) }, { 'n-date': id, ntext: noteOf(id) }), tojadwal: () => { location.hash = HASH.jadwal; }, past: () => { S.past = !S.past; render(); },
    login: () => { flush(); C.login(); }, logout: async () => { if (await ask('Isi planner di perangkat ini dihapus. Salinannya tetap ada di Google Drive Anda.', 'Keluar')) { await flush(); if (!(await C.logout())) toast('Belum bisa keluar, karena data belum tersinkron. Periksa koneksi.'); } },
    fold: () => { S.open ||= new Set(); S.open.has(id) ? S.open.delete(id) : S.open.add(id); render(); }, pick: () => pick(id), impor: () => { if (!C.valid(6e4)) { flush(); return C.login(); } picking = Date.now(); $('impor').click(); }, files: () => loadFiles(), delfile: () => { const f = S.files.find((x) => x.id === id); f && removeFile(f); },
    reload: () => loadCal(), retry: async () => { if (await loadCal()) pending().forEach((t) => sync(t)); else toast(calMsg(S.cal)); } })[b.dataset.do]?.();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { flush(); return; } render(); if (!cur && !uploading() && Date.now() - picking > 3e5 && C.renew()) return; if (mcp && Date.now() - S.calAt > 3e5) loadCal(); });
setInterval(render, 6e4);

/* ---------- Mulai ---------- */
setFilter('semua'); route();
C.hot.snapshot(() => cur ? { kind: cur.kind, item: cur.item || null, f: grab() } : {});
C.hot.ready((d) => { if (d.kind) openSheet(d.kind, d.item || undefined, d.f); });
C.onStatus((s) => { S.drive = s; render(); });
start(); startCal();
}
