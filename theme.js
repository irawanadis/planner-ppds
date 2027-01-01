// Tema terang atau gelap. Kuncinya sama dengan Modul Tahap 2, jadi pilihan di satu aplikasi berlaku di keduanya.
(() => {
  const root = document.documentElement, get = () => { try { return localStorage.getItem('kfr-theme'); } catch { return null; } };
  const apply = () => { const t = get(); if (t === 'dark' || t === 'light') root.dataset.theme = t; else delete root.dataset.theme; };
  apply(); addEventListener('storage', apply);
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#theme')) return;
    const t = (root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark' ? 'light' : 'dark';
    root.dataset.theme = t; try { localStorage.setItem('kfr-theme', t); } catch { /* penyimpanan diblokir: tema tetap berganti */ }
  });
})();
