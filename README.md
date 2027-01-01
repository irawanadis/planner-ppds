# Planner PPDS

Planner harian untuk residen: tugas dengan tenggat, jadwal stase dari Google Calendar, urusan pribadi, dan catatan harian.

Aplikasi: https://irawanadis.github.io/planner-ppds/

## Di mana data disimpan

Repositori ini hanya berisi kode. Tugas dan catatan disimpan di peramban, lalu disinkronkan ke folder aplikasi yang tersembunyi di Google Drive pemakainya. Jadwal dan pengingat ada di Google Calendar. Bahan stase ada di folder `Planner PPDS` di Google Drive, satu subfolder per stase. Tidak ada server lain.

Jangan tulis nama atau nomor rekam medis pasien.

Semua aplikasi di `irawanadis.github.io` berbagi penyimpanan peramban yang sama. Jadi, jangan pasang kode yang tidak dipercaya di repositori lain pada alamat itu.

## Pengaturan Google (sekali saja)

Lakukan dengan akun Google yang kalendernya dipakai.

1. Buka [Google Cloud Console](https://console.cloud.google.com/projectcreate) dan buat proyek bernama `Planner PPDS`.
2. Aktifkan [Google Calendar API](https://console.cloud.google.com/flows/enableapi?apiid=calendar-json.googleapis.com) dan [Google Drive API](https://console.cloud.google.com/flows/enableapi?apiid=drive.googleapis.com) untuk proyek itu.
3. Buka [Google Auth Platform](https://console.cloud.google.com/auth/overview), lalu isi nama aplikasi dan email. Pada Audience, pilih **Personal**. Kalau pilihan itu tidak ada, pilih **External** dan tambahkan email Anda sebagai pengguna uji.
4. Buka [Clients](https://console.cloud.google.com/auth/clients), tekan **Create Client**, lalu pilih **Web application**.
5. Pada **Authorized redirect URIs**, isi persis `https://irawanadis.github.io/planner-ppds/`, termasuk garis miring di akhir.
6. Salin Client ID yang berakhiran `.apps.googleusercontent.com` ke `config.js`. Client ID bukan rahasia. Client secret tidak dipakai, jadi jangan dimasukkan ke sini.

## Impor tugas

Di tab Tugas, tekan **Impor tugas dari berkas JSON**. Tugas dengan `id` yang sudah ada tidak diubah.

```json
{"tugas": [{"id": "contoh-01", "title": "Isi logbook", "date": "2027-01-05", "time": "15:00", "kind": "ppds", "remind": "60"}]}
```

`time` boleh kosong. `kind` berisi `ppds` atau `pribadi`. `remind` berisi `none` atau jumlah menit sebelum tenggat: `0`, `60`, `180`, `1440`.

## Memasang di HP

Buka alamat aplikasi di Safari, tekan Bagikan, lalu Tambah ke Layar Utama. Di Android, pakai menu Chrome, lalu Tambahkan ke layar utama.

## Isi kode

- `app.js`: tampilan dan alur aplikasi.
- `google.js`: masuk dengan Google, penyimpanan, sinkronisasi, dan Google Calendar.
- `config.js`: Client ID.
- `sw.js`: membuka aplikasi saat luring.

Uji: `npm i --no-save playwright && npx playwright install chromium && node test/app.test.js`

Tampilannya mengikuti [Modul Tahap 2](https://github.com/irawanadis/modul-tahap-2). Ikon berasal dari [Ionicons](https://ionic.io/ionicons) dan [Tabler Icons](https://tabler.io/icons) (lisensi MIT). Huruf: Schibsted Grotesk dan Inter (SIL OFL 1.1, lisensinya di `fonts/`).
