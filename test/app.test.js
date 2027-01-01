// Jalankan: npm i --no-save playwright && node test/app.test.js
// Google ditiru seluruhnya, jadi uji ini tidak menyentuh kalender atau Drive asli.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), a = require('assert');
const ROOT = path.join(__dirname, '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const day = (id, summary, x, y) => ({ id, summary, description: 'Status: Terjadwal\nKode: ' + id, start: { date: x }, end: { date: y }, organizer: { self: true }, eventType: 'default', status: 'confirmed' });

const google = () => { const g = { events: [day('a1', 'Stase: IPD + Geriatri', '2027-01-04', '2027-02-15'), day('a2', 'Substase: Pulmonologi', '2027-01-04', '2027-01-16')], file: null, logins: [], calls: [], bodies: [], deny: false, n: 0, drive: [] };
  g.attach = async (ctx) => {
    await ctx.route('https://accounts.google.com/**', (r) => { const q = new URL(r.request().url()).searchParams; g.logins.push(Object.fromEntries(q));
      const h = new URLSearchParams(g.deny ? { error: 'access_denied', state: q.get('state') } : { access_token: 'tok' + g.logins.length, expires_in: '3600', scope: g.noFiles ? q.get('scope').replace(/ \S*drive\.file/, '') : q.get('scope'), state: q.get('state') });
      return r.fulfill({ status: 302, headers: { location: q.get('redirect_uri') + '#' + h } }); });
    await ctx.route('https://www.googleapis.com/**', async (r) => { const q = r.request(), u = new URL(q.url()), m = q.method(), b = q.postDataJSON?.bind(q); g.calls.push(m + ' ' + u.pathname);
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      const json = (o, status = 200) => r.fulfill({ status, headers: cors, contentType: 'application/json', body: status === 204 ? '' : JSON.stringify(o) });
      if (m === 'OPTIONS') return json({});
      if (g.fail) return json({ error: { errors: [{ reason: g.fail[1] }] } }, g.fail[0]);
      const id = decodeURIComponent(u.pathname.split('/').pop());
      if (u.pathname.includes('/calendar/')) {
        if (m === 'GET') return json({ summary: 'uji@example.com', items: g.events });
        if (m === 'DELETE') { const had = g.events.length; g.events = g.events.filter((e) => e.id !== id); return json({}, had === g.events.length ? 410 : 204); }
        const clean = (o) => JSON.parse(JSON.stringify(o), (k, v) => v === null ? undefined : v), body = b(); g.bodies.push([m, body]);
        if (m === 'POST') { const e = { id: 'new' + ++g.n, organizer: { self: true }, ...clean(body) }; g.events.push(e); return json(e); }
        const e = g.events.find((x) => x.id === id); Object.assign(e, clean(body)); return json(e);
      }
      // Berkas bahan: daftar, folder, unggahan dua langkah, dan pindah ke Sampah.
      if (u.searchParams.get('uploadType') === 'resumable') { g.pend = b(); return r.fulfill({ status: 200, headers: { ...cors, 'access-control-expose-headers': 'Location', location: 'https://www.googleapis.com/upload/sesi' } }); }
      if (u.pathname === '/upload/sesi') { if (g.failPut) return json({}, 500); g.drive.push({ id: 'b' + ++g.n, mimeType: 'application/pdf', size: '2400000', webViewLink: 'https://drive.google.com/file/d/b' + g.n, ...g.pend }); return json({ id: 'b' + g.n }); }
      if (m === 'POST' && b().mimeType) { const d = { id: 'd' + ++g.n, ...b() }; g.drive.push(d); return json(d); }
      if (m === 'PATCH' && !u.pathname.startsWith('/upload/')) { a.deepEqual(b(), { trashed: true }); g.drive = g.drive.filter((x) => x.id !== id); return json({}); }
      if (m === 'GET' && u.searchParams.get('q') === 'trashed=false') return json({ files: g.drive });
      if (u.pathname.startsWith('/upload/')) { g.file = q.postData(); return json({ id: 'f' }); }
      if (m === 'POST') { a.deepEqual(b().parents, ['appDataFolder']); g.file = ''; return json({ id: 'f' }); }
      if (u.searchParams.get('alt') === 'media') return r.fulfill({ status: 200, headers: cors, body: g.file });
      return json({ files: g.file === null ? [] : [{ id: 'f' }] }); });
  }; return g; };

(async () => {
  const server = http.createServer((q, s) => { let f = path.join(ROOT, q.url.split('?')[0].replace('/planner-ppds', '')); if (f.endsWith(path.sep)) f += 'index.html';
    if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'text/plain' });
    s.end(f.endsWith('config.js') ? `const PLANNER_CLIENT_ID = '${q.headers['x-no-id'] ? '' : 'uji.apps.googleusercontent.com'}';` : fs.readFileSync(f)); });
  await new Promise((r) => server.listen(0, r)); const URL0 = `http://localhost:${server.address().port}/planner-ppds/`, b = await chromium.launch(), errs = [];
  const device = async (g, extra = {}) => { const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Jakarta', locale: 'id-ID', hasTouch: true, isMobile: true, ...extra }); await g.attach(ctx);
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
    await p.clock.install({ time: new Date('2027-01-05T08:00:00+07:00') }); await p.goto(URL0); await p.waitForTimeout(300); return p; };
  const W = (p, ms = 700) => p.waitForTimeout(ms), text = (p, s) => p.textContent(s);
  const add = async (p, title, date, time) => { await p.click('#add'); await W(p, 400); await p.fill('#t-title', title); await p.fill('#t-date', date); if (time) await p.fill('#t-time', time); await p.click('#s-save'); await W(p); };

  const main = (async () => { const g = google(), p = await device(g);
    a.match(await text(p, '#card'), /Masuk dengan Google/); a.equal(g.logins.length, 0);
    await p.click('#theme'); a.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark'); await p.reload(); await W(p, 300); a.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark');
    await add(p, 'Isi logbook', '2027-01-05', '15:00'); a.match(await text(p, '#l-hari'), /Isi logbook/); // bisa dipakai sebelum masuk
    await p.click('#card [data-do=login]'); await W(p, 1000);
    a.equal(g.logins[0].redirect_uri, URL0); a.equal(g.logins[0].response_type, 'token'); a.equal(g.logins[0].prompt, undefined); a(!p.url().includes('access_token'));
    a.match(await text(p, '#card'), /IPD \+ Geriatri.*Hari 2 dari 42/); await W(p, 400);
    let c = g.bodies[0]; a.equal(c[0], 'POST'); a.equal(c[1].summary, 'Tenggat: Isi logbook'); a.deepEqual(c[1].start, { dateTime: '2027-01-05T15:00:00', timeZone: 'Asia/Jakarta', date: null }); a.deepEqual(c[1].reminders, { useDefault: false, overrides: [{ method: 'popup', minutes: 60 }] });
    a.equal(g.events.filter((e) => e.summary.startsWith('Tenggat')).length, 1); await W(p, 1800); a.match(g.file, /Isi logbook/);
    // perangkat kedua mendapat data yang sama, lalu perubahannya kembali
    const q = await device(g); await q.click('#card [data-do=login]'); await W(q, 1000); a.match(await text(q, '#l-hari'), /Isi logbook/);
    await q.click('#l-hari [aria-label="Tandai selesai: Isi logbook"]'); await W(q, 2400); a.equal(g.events.filter((e) => e.summary.startsWith('Tenggat')).length, 0);
    await p.reload(); await W(p, 800); a(!/Isi logbook/.test(await text(p, '#l-hari')));
    // hapus di satu perangkat tidak muncul lagi dari perangkat lain
    await add(p, 'Besok saja', '2027-01-06'); a(!/Besok saja/.test(await text(p, '#l-hari'))); await add(p, 'Sementara', '2027-01-05'); await W(p, 1800); await q.reload(); await W(q, 800); a.match(await text(q, '#l-hari'), /Sementara/);
    await q.click('#l-hari >> text=Sementara'); await W(q, 400); await q.click('#s-del'); await W(q, 2400); await p.reload(); await W(p, 800); a(!/Sementara/.test(await text(p, '#l-hari')));
    // ubah jadwal
    await p.click('[data-tab=jadwal]'); await W(p, 300); await p.click('#l-jadwal >> text=Pulmonologi'); await W(p, 400); await p.fill('#e-end', '2027-01-16'); await p.click('#s-save'); await W(p);
    c = g.bodies.pop(); a.equal(c[0], 'PATCH'); a.deepEqual(c[1].end, { date: '2027-01-17', dateTime: null, timeZone: null });
    // sesi habis: perpanjang diam-diam saat dibuka lagi
    await p.clock.fastForward(36e5); const n = g.logins.length; await p.reload(); await W(p, 1000); a.equal(g.logins.length, n + 1); a.equal(g.logins[n].prompt, 'none'); a.equal(g.logins[n].login_hint, 'uji@example.com'); a(p.url().endsWith('#jadwal'));
    // sesi habis saat lembar terbuka: isian kembali setelah masuk
    await p.click('#l-jadwal >> text=Pulmonologi'); await W(p, 400); await p.fill('#e-title', 'Pulmonologi B'); await p.evaluate(() => localStorage.removeItem('planner.token')); await p.click('#s-save'); await W(p, 1200);
    a.equal(await p.inputValue('#e-title'), 'Pulmonologi B'); await p.click('#s-save'); await W(p); a(g.events.some((e) => e.summary === 'Substase: Pulmonologi B'));
    // perpanjangan diam-diam ditolak: tidak berputar, jadwal terakhir tetap tampil
    g.deny = true; await p.clock.fastForward(36e5); const k = g.logins.length; await p.reload(); await W(p, 1200); a.equal(g.logins.length, k + 1); a.match(await text(p, '#l-jadwal'), /Masuk dengan Google.*Pulmonologi B/);
    g.deny = false; await p.click('#l-jadwal [data-do=login]'); await W(p, 1000); await p.click('[data-do=logout]'); await W(p, 400); await p.click('#ask-yes'); await W(p, 1200); a.equal(await p.evaluate(() => localStorage.getItem('planner.docs')), null); a.match(g.file, /Isi logbook/);
    console.log('masuk, sinkron, jadwal, sesi, keluar: lolos'); })();

  const bahan = (async () => { const g = google(); g.noFiles = true; const p = await device(g), pdf = (name) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
    const unggah = async (stase, files) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), p.click(`[data-do=pick][data-id="${stase}"]`)]); await c.setFiles(files); await W(p, 1000); };
    await p.click('#card [data-do=login]'); await W(p, 800); await p.click('[data-tab=bahan]'); await W(p, 300);
    a.match(await text(p, '#l-bahan'), /Izinkan Google Drive/); a.equal(await p.$('[data-do=pick]'), null); a.match(await text(p, '#l-bahan'), /IPD \+ Geriatri.*Sekarang.*Pulmonologi.*Umum/);
    g.noFiles = false; await p.click('#l-bahan [data-do=login]'); await W(p, 1000); a(p.url().endsWith('#bahan'));
    await unggah('IPD + Geriatri', [pdf('Modul DM.pdf'), pdf('<b>Sepsis</b>.pdf')]);
    a.deepEqual(g.drive.map((f) => f.name), ['Planner PPDS', 'IPD + Geriatri', 'Modul DM.pdf', '<b>Sepsis</b>.pdf']); a.deepEqual(g.drive.slice(1).map((f) => f.parents[0]), [g.drive[0].id, g.drive[1].id, g.drive[1].id]);
    a.match(await text(p, '#l-bahan'), /2 berkas.*Modul DM\.pdf2,4 MB.*<b>Sepsis/); a.equal(await p.getAttribute('.file a', 'href'), g.drive[2].webViewLink);
    await p.click('[data-do=fold][data-id=Umum]'); await unggah('Umum', [pdf('Jadwal.pdf')]); a.equal(g.drive.filter((f) => f.name === 'Planner PPDS').length, 1);
    await p.click('[aria-label="Hapus berkas: Modul DM.pdf"]'); await W(p, 300); await p.click('#ask-yes'); await W(p, 700); a(!/Modul DM/.test(await text(p, '#l-bahan'))); a(!g.drive.some((f) => f.name === 'Modul DM.pdf'));
    g.failPut = true; await unggah('Umum', [pdf('Gagal.pdf')]); a.match(await text(p, '#l-bahan'), /Gagal\.pdf.*Google sedang tidak menjawab/); a.equal(await p.$('progress'), null);
    console.log('bahan stase: lolos'); })();

  const impor = (async () => { const g = google(), p = await device(g), T = (id, x) => ({ id, title: 'Tugas ' + id, date: '2027-01-06', time: '', kind: 'ppds', remind: 'none', ...x });
    const buka = async (isi) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-do=impor]')]); await c.setFiles({ name: 't.json', mimeType: 'application/json', buffer: Buffer.from(typeof isi === 'string' ? isi : JSON.stringify(isi)) }); await W(p, 700); };
    const jumlah = () => p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('planner.docs') || '{}')).filter((x) => x.d?.title).length);
    await p.click('#card [data-do=login]'); await W(p, 800); await p.click('[data-tab=tugas]'); await W(p, 300);
    for (const [isi, pesan] of [['{rusak', /bukan JSON/], [{ tugas: [] }, /Tidak ada daftar/], [{ tugas: [T('a'), T('b', { date: '2027-02-30' })] }, /nomor 2.*"date"/], [{ tugas: [T('a', { remind: '5' })] }, /"remind"/], [{ tugas: [T('a/b')] }, /"id"/]]) { await buka(isi); a.match(await text(p, '#toast'), pesan); a.equal(await jumlah(), 0); }
    await buka({ tugas: [T('a'), T('b', { title: '<b>x</b>', time: '10:00', remind: '60', date: '2027-01-08' })] }); a.match(await text(p, '#ask-t'), /^2 tugas akan ditambahkan, 6 Jan sampai 8 Jan\.$/); await p.click('#ask-yes'); await W(p, 900);
    a.equal(await jumlah(), 2); a.match(await text(p, '#l-tugas'), /Tugas a.*<b>x<\/b>/); a.equal(g.events.filter((e) => e.summary.startsWith('Tenggat')).length, 1);
    await p.click('#l-tugas [aria-label="Tandai selesai: Tugas a"]'); await W(p, 500);
    await buka({ tugas: [T('a'), T('c')] }); a.match(await text(p, '#ask-t'), /^1 tugas.*1 tugas yang sudah ada tidak diubah/); await p.click('#ask-yes'); await W(p, 700); a.equal(await jumlah(), 3); a(await p.$('[aria-label="Batalkan selesai: Tugas a"]'));
    await p.click('#toast button'); await W(p, 500); a.equal(await jumlah(), 2);
    if (process.env.BERKAS) { await buka(fs.readFileSync(process.env.BERKAS, 'utf8')); console.log(await text(p, '#ask-t')); await p.click('#ask-yes'); await W(p, 1500); console.log('isi planner:', await jumlah()); await p.evaluate(() => document.querySelector('#toast').classList.remove('show')); await W(p, 500); await p.screenshot({ path: process.env.POTRET }); }
    console.log('impor tugas: lolos'); })();

  const other = (async () => { const g = google(), p = await device(g, { extraHTTPHeaders: { 'x-no-id': '1' } }); a.match(await text(p, '#card'), /belum diatur/);
    const h = google(), q = await device(h); h.fail = [403, 'accessNotConfigured']; await q.click('#card [data-do=login]'); await W(q, 1000); a.match(await text(q, '#card'), /belum aktif/); a.match(await text(q, '#warn'), /belum tersinkron/);
    // berkas Drive rusak tidak ditimpa
    h.fail = null; h.file = '{rusak'; await add(q, 'Uji', '2027-01-06'); await W(q, 1800); a.equal(h.file, '{rusak'); a.match(await text(q, '#warn'), /belum tersinkron/);
    // token dari alamat yang tidak diminta ditolak
    const z = await device(google()); await z.goto(URL0 + '#access_token=x&expires_in=3600&state=palsu'); await z.reload(); await W(z, 400); a.equal(await z.evaluate(() => localStorage.getItem('planner.token')), null);
    console.log('kondisi gagal: lolos'); })();
  await Promise.all([main, bahan, impor, other]); a.deepEqual(errs, []); await b.close(); server.close(); console.log('semua lolos');
})().catch((e) => { console.error(e); process.exit(1); });
