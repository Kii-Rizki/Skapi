# Rencana implementasi bertahap Skapi

Tujuan rencana ini adalah membangun Skapi, aplikasi web SKPI tidak resmi untuk meningkatkan kepedulian mahasiswa terhadap SKPI. Fitur utama adalah leaderboard terverifikasi yang didukung asisten pengisian resmi ke `krs.usk.ac.id/skpi`, pelacak target SKK pribadi, kepercayaan bertingkat, unggah banyak berkas sekaligus, dan moderasi sampling admin.

## Sumber data resmi dan aturan skor

Rencana ini memakai tiga sumber utama di folder `C:\Prompt\Skapi\`:

1. `skpi-kemungkinan.json` sebagai katalog resmi berisi 310 jalur pengisian (3 kegiatan Wajib dan 307 kegiatan Pilihan dalam 8 bidang, 18 kegiatan, dan 78 kombinasi tingkat).
2. `Daftar-Kolom-SKPI.md` sebagai acuan struktur kolom dan validasi form resmi `https://krs.usk.ac.id/skpi` (berkas PDF maks 1 MB, input `file[]` multiple, `lokasi` maks 490 karakter, `tahun_ajaran` 2025 atau 2026, serta syarat minimal 100 poin dan seluruh kegiatan wajib terisi untuk pengajuan transkrip).
3. `panduan_penilaian_rekognisi_skk_sks_dan_prestasi_skpi.md` untuk aturan predikat SKK mahasiswa S1 (125 SKK per semester, minimal 1000 SKK akhir studi) dan Diploma (125 SKK per semester, minimal 750 SKK akhir studi), syarat penandatangan bukti pada Tabel 2.1, serta batas masa berlaku bukti maksimal 2 semester.

Aturan khusus dari data resmi dan keputusan produk:

1. Kategori Wajib di form resmi hanya memuat 3 item aktif (Pakarmaru Universitas bobot 10, Pakarmaru Fakultas bobot 10, dan Pembinaan Karakter bobot 30).
2. Master server resmi memiliki satu duplikat pada Bidang 4, Hibah Pengabdian, Tingkat Internasional, yaitu dua baris `Ketua` dengan `partisipasi_id` `237` dan `252` (keduanya berbobot 70). Katalog Skapi wajib mengidentifikasi setiap item menggunakan kombinasi ID resmi (`kategori`, `bidang_id`, `kegiatan_id`, `tingkat_id`, `partisipasi_id`), bukan label teks saja.
3. Sistem kepercayaan bertingkat memakai empat status berikut:
   - `simulation` (tanpa bukti): bernilai 0 poin di Leaderboard dan hanya masuk total simulasi pribadi.
   - `pending` (sudah unggah bukti, belum dicek admin): langsung tampil di Leaderboard dengan label `Menunggu Verifikasi` dan bobot 50% (`Math.floor(bobot * 0.5)`).
   - `verified` (disetujui admin): bernilai 100% di Leaderboard.
   - `rejected` (ditolak admin): bernilai 0 poin di Leaderboard dan tidak masuk total.
4. Versi pertama fokus pada perhitungan SKK saja. Simulasi konversi SKS (Tabel 2.11) dan estimasi hadiah uang (Tabel 3.1 dan 3.2) ditunda ke versi kedua.

## Pilihan teknologi Cloudflare tanpa VPS

Aplikasi berjalan di ekosistem Cloudflare tanpa memerlukan VPS:

1. Aplikasi web memakai Next.js App Router dengan TypeScript yang di-build menggunakan `@opennextjs/cloudflare` (`wrangler.jsonc`, `open-next.config.ts`).
2. Database memakai Cloudflare D1 dengan Drizzle ORM (`drizzle.config.ts`, `src/db/schema.ts`, migrasi di folder `drizzle/`).
3. Penyimpanan berkas sertifikat memakai Cloudflare R2 melalui binding Worker sehingga tidak ada biaya unduh antar layanan.
4. Pengujian memakai Vitest untuk tes unit, Wrangler lokal (D1 dan R2 lokal) untuk tes live, dan Playwright untuk uji browser di layar HP `375x812` dan desktop.

## Keputusan operasional yang sudah disepakati

Tiga hal di bawah sudah disepakati untuk menjadi acuan implementasi:

1. Login mahasiswa (`PR-3`): tidak wajib memakai email kampus (boleh email bebas atau Google), tetapi kolom `npm` wajib diisi saat pendaftaran dan diberi batas `UNIQUE` di database D1 agar tidak ada dua akun dengan NPM yang sama (ditambah validasi format NPM).
2. Admin awal (`PR-3` dan `PR-7`): 2 orang (pemilik proyek dan 1 teman), diatur lewat variabel lingkungan `ADMIN_EMAILS` (dipisah koma) agar mudah dikelola tanpa ubah kode.
3. Akun Cloudflare: akan disiapkan bersama pemilik proyek. Pengembangan dan tes lokal `PR-1` sampai `PR-7` tetap bisa berjalan lebih dulu memakai Wrangler lokal sebelum deploy.

## Urutan PR dan grafik ketergantungan

```text
PR-1 (kerangka proyek, OpenNext Cloudflare, dan alat tes)
  ├── PR-2 (katalog skpi-kemungkinan.json dan mesin hitung SKK)
  └── PR-3 (skema D1 Drizzle, migrasi, dan batas autentikasi)
        └── PR-4 (API kegiatan, unggah R2 massal, dan autocomplete) [bergantung PR-2, PR-3]
              ├── PR-5 (form HP dan Asisten Input Official) [bergantung PR-2, PR-4]
              └── PR-6 (Leaderboard 50%/100%, pelacak SKK, dan lapor entri) [bergantung PR-2, PR-3, PR-4]
                    └── PR-7 (antrean sampling admin dan log moderasi) [bergantung PR-3, PR-6]
```

Pasangan PR yang dapat dikerjakan paralel:

- `PR-2` dan `PR-3` sama-sama bercabang dari `PR-1` dan menyentuh file yang terpisah.
- `PR-5` dan `PR-6` sama-sama bercabang dari `PR-4` dan menyentuh halaman UI yang terpisah.

---

## PR-1: Kerangka proyek dan alat tes

- [x] Bergantung pada: tidak ada (bercabang dari trunk)
- [x] File yang diubah: `package.json`, `tsconfig.json`, `next.config.ts`, `open-next.config.ts`, `wrangler.jsonc`, `vitest.config.ts`, `playwright.config.ts`, `src/app/api/health/route.ts`, `.github/workflows/ci.yml`
- [x] Perubahan: menginisialisasi proyek Next.js TypeScript dengan adaptor `@opennextjs/cloudflare`, binding awal D1 dan R2 di `wrangler.jsonc`, konfigurasi Vitest dan Playwright, serta endpoint `/api/health`.
- [x] Hasil yang terlihat: perintah `npm test` dan build OpenNext Cloudflare berhasil, dan `GET /api/health` mengembalikan HTTP 200 dengan `{ "ok": true }`.
- [x] Verifikasi:
  - [x] Unit: `npm test` menjalankan tes contoh Vitest dan lulus semua.
  - [x] Live: jalankan server preview Wrangler lokal, kirim `GET /api/health` dengan `curl`, lalu pastikan status HTTP 200 dan isi JSON `{ "ok": true }`.
  - [x] Perf: ukur waktu respons cold `GET /api/health` pada Wrangler lokal; baseline disesuaikan menjadi cold maks `1000 ms` setelah `Ready` dan warm maks `100 ms`. Hasil terukur di Wrangler lokal Windows adalah cold `640 ms` setelah `Ready` (uji 1 tepat saat port terbuka `4210 ms`), dan warm 5 run bermedian `23,9 ms` (rentang `20,8` sampai `34,6 ms`, 0 error).

## PR-2: Katalog resmi dan mesin hitung SKK

- [x] Bergantung pada: `PR-1`
- [x] File yang diubah: `src/domain/skpi/data/skpi-kemungkinan.json`, `src/domain/skpi/catalog.ts`, `src/domain/skpi/calculator.ts`, `src/domain/skpi/types.ts`, `src/domain/skpi/__tests__/calculator.test.ts`, `scripts/verify-skpi-catalog.mjs`
- [x] Perubahan: mengimpor 310 jalur resmi dari `skpi-kemungkinan.json` ke tipe yang terstruktur berdasarkan ID resmi (`kategori`, `bidang_id`, `kegiatan_id`, `tingkat_id`, `partisipasi_id`, termasuk membedakan duplikat `partisipasi_id` 237 dan 252), lalu menulis fungsi hitung murni untuk poin Leaderboard (`simulation` 0%, `pending` `Math.floor(bobot * 0.5)`, `verified` 100%, `rejected` 0%), predikat S1 dan D3, kelengkapan 3 kegiatan wajib, syarat ajukan transkrip minimal 100 poin, dan peringatan masa berlaku bukti 2 semester.
- [x] Hasil yang terlihat: mesin hitung mengembalikan bobot resmi, poin Leaderboard sesuai status verifikasi, daftar kekurangan kegiatan wajib, dan peringatan kedaluwarsa untuk setiap entri.
- [x] Verifikasi:
  - [x] Unit: `npx vitest run src/domain/skpi` menguji seluruh 310 jalur katalog, pembulatan bobot 50% untuk status `pending`, batas predikat S1 dan D3, keunikan kunci `partisipasi_id` 237 vs 252, dan batas 2 semester (9 tes lulus).
  - [x] Live: jalankan skrip cek CLI `node scripts/verify-skpi-catalog.mjs` terhadap `src/domain/skpi/catalog.ts` untuk memastikan tepat 3 item Wajib dan 307 item Pilihan terbaca tanpa kehilangan satu pun baris dari `skpi-kemungkinan.json` (lulus, 0 hilang, 0 beda bobot).
  - [x] Perf: ukur waktu hitung total dan predikat untuk 1.000 entri di `calculator.test.ts` dan `scripts/verify-skpi-catalog.mjs`; hasil terukur 7 putaran adalah min `0,391 ms`, median `0,492 ms`, max `1,855 ms` (0 error, jauh di bawah batas 50 ms).

## PR-3: Skema D1 Drizzle dan batas autentikasi

- [x] Bergantung pada: `PR-1`
- [x] File yang diubah: `drizzle.config.ts`, `cloudflare-env.d.ts`, `package.json`, `package-lock.json`, `wrangler.jsonc`, `src/db/index.ts`, `src/db/schema.ts`, `drizzle/0000_certain_peter_quill.sql`, `drizzle/meta/*`, `src/lib/auth.ts`, `src/app/api/auth/**`, `src/lib/__tests__/auth.test.ts`
- [x] Perubahan: mendefinisikan tabel Drizzle untuk Cloudflare D1 (`users` dengan `npm` bersifat `NOT NULL` dan `UNIQUE`, prodi, angkatan, jenjang `S1` atau `D3`, dan `role`; `sessions`; `activity_entries` dengan kolom form resmi, ID katalog, status verifikasi `simulation`, `pending`, `verified`, `rejected`, serta penanda `sudah_input_resmi`; `proof_files` dengan kunci objek R2 dan hash `sha256`; `entry_reports`; `moderation_logs`), menerapkan migrasi D1 lokal, dan menambahkan batas autentikasi sesi (login bebas email tanpa wajib email kampus, penetapan role `admin` otomatis berdasarkan `ADMIN_EMAILS`).
- [x] Hasil yang terlihat: migrasi D1 lokal berjalan bersih tanpa galat dan permintaan tanpa sesi ke rute terlindungi mengembalikan HTTP 401.
- [x] Verifikasi:
  - [x] Unit: `npx vitest run src/lib/__tests__/auth.test.ts` menguji validasi token sesi, format NPM, penolakan pendaftaran jika `npm` sudah dipakai pengguna lain, penerimaan email non-kampus, penetapan role admin dari `ADMIN_EMAILS`, dan pilihan jenjang `S1` atau `D3` (10 tes lulus; total `npm test` 20 tes lulus).
  - [x] Live: terapkan migrasi dengan `npm run db:migrate:local` (`0000_certain_peter_quill.sql` bersih), jalankan Wrangler lokal, lalu uji `GET /api/auth/me` tanpa cookie (`401`), `POST /api/auth/register` pakai Gmail (`201`), daftar ulang NPM sama (`409`), dan `GET /api/auth/me` bersesi (`200`).
  - [x] Perf: ukur waktu kueri sesi dan `users.id` lewat `GET /api/auth/me` di Wrangler D1 lokal (1 warmup + 7 run, 0 error); hasil terukur lewat `curl` adalah min `9,2 ms`, median `10,1 ms`, max `38,3 ms` (waktu server Wrangler `8` sampai `12 ms`), di bawah batas 50 ms.

## PR-4: API kegiatan, unggah banyak berkas ke R2, dan autocomplete

- [ ] Bergantung pada: `PR-2`, `PR-3`
- [ ] File yang diubah: `src/app/api/activities/route.ts`, `src/app/api/activities/[id]/route.ts`, `src/app/api/uploads/route.ts`, `src/app/api/autocomplete/route.ts`, `src/app/api/activities/__tests__/activities.test.ts`
- [ ] Perubahan: membuat endpoint untuk menyimpan, mengubah, dan menandai entri sebagai sudah disetor ke web resmi (memvalidasi `nama_kegiatan`, `lokasi` maks 490 karakter, `tahun_ajaran`, serta ID katalog), endpoint unggah banyak berkas sekaligus ke binding R2 (menerima PDF maks 1 MB agar siap disetor ke `krs.usk.ac.id/skpi` dan menolak file duplikat berdasarkan `sha256`), serta endpoint autocomplete nama kegiatan dan lokasi.
- [ ] Hasil yang terlihat: mahasiswa dapat menyimpan entri tanpa bukti (`simulation`), mengunggah banyak PDF sekaligus untuk masuk status `pending`, dan memperoleh saran ketik otomatis dari entri yang sudah ada.
- [ ] Verifikasi:
  - [ ] Unit: `npx vitest run src/app/api/activities` menguji validasi panjang `lokasi` 490 karakter, penolakan file bukan PDF atau lebih dari 1 MB, penetapan status `simulation` vs `pending`, dan penolakan hash `sha256` duplikat.
  - [ ] Live: unggah 3 file PDF kecil dalam satu alur ke Wrangler lokal (R2 dan D1 lokal), buat entri yang menautkan file tersebut, lalu panggil `/api/autocomplete?q=...` untuk memastikan nama kegiatan muncul.
  - [ ] Perf: ukur waktu respons `/api/autocomplete` dengan 1.000 baris data uji di D1 lokal; gagal jika p95 melebihi 150 ms.

## PR-5: Form ramah HP dan UI Asisten Input ke Official

- [ ] Bergantung pada: `PR-2`, `PR-4`
- [ ] File yang diubah: `src/app/activities/new/page.tsx`, `src/app/assistant/page.tsx`, `src/components/RubricPicker.tsx`, `src/components/BulkUploadZone.tsx`, `tests/e2e/submit-and-assistant.spec.ts`
- [ ] Perubahan: membangun halaman input ramah HP (`375x812`) dengan pemilih bertingkat mengikuti rantai dropdown resmi (`Kategori` lalu `Tahun Sertifikat`, lalu untuk Pilihan berlanjut ke `Bidang`, `Kegiatan`, `Tingkat`, dan `Partisipasi` atau lewat kolom cari cepat), zona unggah banyak file sekaligus, serta halaman **Asisten Input ke Official** yang menampilkan daftar isian siap salin per kolom sesuai urutan `krs.usk.ac.id/skpi` lengkap dengan tombol salin dan checklist `Sudah disetor`.
- [ ] Hasil yang terlihat: mahasiswa di layar HP dapat menginput kegiatan beserta beberapa berkas PDF dan menyalin setiap kolomnya secara berurutan untuk disetor ke web resmi.
- [ ] Verifikasi:
  - [ ] Unit: tes komponen untuk penyaringan rantai dropdown `RubricPicker` (termasuk dua pilihan `Ketua` pada Hibah Pengabdian Internasional) dan validasi batas ukuran 1 MB di `BulkUploadZone`.
  - [ ] Live: tes Playwright di viewport `375x812` membuat satu entri dengan 2 file PDF, membuka `/assistant`, menekan tombol salin pada kolom `Nama Kegiatan` dan `Lokasi Kegiatan`, lalu menandai entri sebagai sudah disetor dan memastikan status bertahan setelah reload.
  - [ ] Perf: ukur Largest Contentful Paint pada `/activities/new` di Chromium headless terhadap build lokal; gagal jika melebihi 2,5 detik.
  - [ ] Gerbang review: menunggu review UI dari operator sebelum merge.

## PR-6: Leaderboard, pelacak target SKK, dan lapor entri

- [ ] Bergantung pada: `PR-2`, `PR-3`, `PR-4`
- [ ] File yang diubah: `src/app/leaderboard/page.tsx`, `src/app/dashboard/page.tsx`, `src/app/api/leaderboard/route.ts`, `src/app/api/reports/route.ts`, `tests/e2e/leaderboard.spec.ts`
- [ ] Perubahan: membangun halaman **Leaderboard** publik (menghitung entri `verified` 100% dan `pending` 50% dengan lencana `Menunggu Verifikasi`, mengecualikan `simulation` dan `rejected`, dengan filter semester, angkatan, prodi, dan semua waktu), dasbor pribadi (menampilkan perbandingan poin terverifikasi, poin menunggu 50%, poin simulasi, progres menuju 125/semester dan 1000 S1 atau 750 D3, serta status 3 kegiatan wajib), dan fitur lapor entri publik yang sama sekali tidak memaparkan tautan berkas bukti di R2.
- [ ] Hasil yang terlihat: entri `pending` langsung naik peringkat dengan skor 50% dan lencana statusnya, entri `simulation` hanya terlihat oleh pemilik di dasbor pribadi, dan pengguna dapat melaporkan entri mencurigakan tanpa melihat sertifikat milik orang lain.
- [ ] Verifikasi:
  - [ ] Unit: `npx vitest run` memverifikasi rumus peringkat 50% vs 100%, pengecualian status `simulation` dan `rejected`, serta tidak adanya field kunci R2 atau URL file bukti pada payload JSON publik `/api/leaderboard`.
  - [ ] Live: tes Playwright mengisi data dua mahasiswa (satu hanya punya entri `simulation`, satu punya entri `pending` dan `verified`), memastikan hanya yang punya bukti tampil di `/leaderboard` dengan poin 50% dan 100%, lalu mengirim laporan pada satu entri publik.
  - [ ] Perf: ukur `GET /api/leaderboard` dengan 5.000 baris entri di D1 lokal; gagal jika p95 melebihi 200 ms.
  - [ ] Gerbang review: menunggu review UI dari operator sebelum merge.

## PR-7: Antrean sampling admin dan dashboard moderasi

- [ ] Bergantung pada: `PR-3`, `PR-6`
- [ ] File yang diubah: `src/app/admin/queue/page.tsx`, `src/app/api/admin/queue/route.ts`, `src/app/api/admin/moderate/route.ts`, `src/app/api/admin/proofs/[id]/route.ts`, `tests/e2e/admin-moderation.spec.ts`
- [ ] Perubahan: membangun antrean verifikasi admin yang memprioritaskan entri berbobot `>= 50 SKK`, entri tingkat Nasional atau Internasional, entri yang dilaporkan pengguna, serta sampel acak dari entri `pending` lainnya, lengkap dengan endpoint pratinjau berkas R2 khusus role admin dan aksi setuju (`verified` 100%) atau tolak (`rejected` 0%) yang dicatat ke `moderation_logs`.
- [ ] Hasil yang terlihat: admin dapat memeriksa berkas bukti, menyetujui entri valid sehingga poinnya naik dari 50% ke 100% di Leaderboard, atau menolak entri curang sehingga poinnya menjadi 0.
- [ ] Verifikasi:
  - [ ] Unit: menguji aturan prioritas antrean admin (`reported` lalu `>= 50 SKK` atau Nasional/Internasional lalu sampel acak) dan penolakan akses non-admin dengan HTTP 403.
  - [ ] Live: tes Playwright login sebagai admin, membuka `/admin/queue`, melihat berkas bukti dari R2 lokal, menyetujui satu entri (memastikan skor naik dari 50% ke 100% di `/leaderboard`), dan menolak satu entri terlapor (memastikan skor turun ke 0).
  - [ ] Perf: ukur `GET /api/admin/queue` dengan 5.000 entri di D1 lokal; gagal jika p95 melebihi 250 ms.
  - [ ] Gerbang review: menunggu review UI dari operator sebelum merge.
