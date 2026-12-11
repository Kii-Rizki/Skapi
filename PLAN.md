# Rencana implementasi bertahap Skapi

Tujuan rencana ini adalah membangun Skapi, aplikasi web SKPI tidak resmi untuk meningkatkan kepedulian mahasiswa terhadap SKPI. Fitur utama adalah leaderboard terverifikasi yang didukung asisten pengisian resmi ke `krs.usk.ac.id/skpi`, pelacak target SKK pribadi, kepercayaan bertingkat, unggah banyak berkas sekaligus ke draft, kontrol privasi nama dan NPM, serta moderasi sampling admin.

## Sumber data resmi dan aturan skor

Rencana ini memakai tiga sumber utama di folder `C:\Prompt\Skapi\`:

1. `skpi-kemungkinan.json` sebagai katalog resmi berisi 310 jalur pengisian (3 kegiatan Wajib dan 307 kegiatan Pilihan dalam 8 bidang, 18 kegiatan, dan 78 kombinasi tingkat).
2. `Daftar-Kolom-SKPI.md` sebagai acuan struktur kolom dan validasi form resmi `https://krs.usk.ac.id/skpi` (berkas PDF maks 1 MB, input `file[]` multiple, `lokasi` maks 490 karakter, `tahun_ajaran` 2025 atau 2026, serta syarat minimal 100 poin dan seluruh kegiatan wajib terisi untuk pengajuan transkrip).
3. `panduan_penilaian_rekognisi_skk_sks_dan_prestasi_skpi.md` untuk aturan predikat SKK mahasiswa S1 (125 SKK per semester, minimal 1000 SKK akhir studi) dan Diploma (125 SKK per semester, minimal 750 SKK akhir studi), syarat penandatangan bukti pada Tabel 2.1, serta batas masa berlaku bukti maksimal 2 semester.

Aturan khusus dari data resmi:

1. Kategori Wajib di form resmi hanya memuat 3 item aktif (Pakarmaru Universitas bobot 10, Pakarmaru Fakultas bobot 10, dan Pembinaan Karakter bobot 30).
2. Master server resmi memiliki satu duplikat pada Bidang 4, Hibah Pengabdian, Tingkat Internasional, yaitu dua baris `Ketua` dengan `partisipasi_id` `237` dan `252` (keduanya berbobot 70). Katalog Skapi mengidentifikasi setiap item menggunakan kombinasi ID resmi (`kategori`, `bidang_id`, `kegiatan_id`, `tingkat_id`, `partisipasi_id`), bukan label teks saja.
3. Versi pertama fokus pada perhitungan SKK saja. Simulasi konversi SKS (Tabel 2.11) dan estimasi hadiah uang (Tabel 3.1 dan 3.2) ditunda ke versi kedua.

## Keputusan desain hasil audit yang sudah terkunci

Enam perbaikan desain di bawah menggantikan asumsi lama sebelum `PR-4` dimulai:

1. **Unggah banyak PDF (dua mode):**
   - Mode A (bulk ke daftar draft): mahasiswa mengunggah banyak PDF sekaligus, lalu sistem membuat banyak entri `draft` terpisah (1 PDF menjadi 1 draft dengan saran nama kegiatan dari nama file). Status `draft` tidak masuk Leaderboard maupun total simulasi sampai mahasiswa melengkapi datanya.
   - Mode B (multi-file dalam 1 kegiatan): satu entri kegiatan tetap dapat menautkan lebih dari 1 berkas PDF, sesuai dukungan `file[]` multiple di form resmi.
2. **Aturan anti-spam poin menunggu verifikasi (`pending` 50%):**
   - Status entri terdiri atas lima nilai: `draft` (0% dan tidak dihitung), `simulation` (tanpa bukti, 0% di Leaderboard dan hanya masuk simulasi pribadi), `pending` (ada bukti dan belum dicek admin, langsung tampil di Leaderboard berlabel `Menunggu Verifikasi` bernilai 50% memakai `Math.floor(bobot * 0.5)`), `verified` (100% di Leaderboard), dan `rejected` (0% dan tidak dihitung).
   - Total poin `pending` (setelah dikali 50%) yang dihitung ke Leaderboard dibatasi maksimal **150 poin aktif per mahasiswa**. Entri `pending` di atas batas tersebut tetap berada di antrean verifikasi dan akan masuk penuh 100% setelah disetujui admin.
   - Jika mahasiswa mendapat **3 kali penolakan admin (`rejected`)**, akun ditandai `pending_blocked = true` sehingga seluruh poin `pending`-nya dibekukan sementara dari Leaderboard sampai ditinjau admin.
3. **Privasi Leaderboard publik:**
   - Semua akun tampil di Leaderboard tanpa fitur keluar penuh, dengan dua kontrol privasi pada pengaturan akun: `is_anonymous_name` (menampilkan nama samaran stabil seperti `Mahasiswa #A4F2` di Leaderboard publik, sementara Prodi dan Angkatan tetap tampil; admin tetap melihat nama asli) dan `hide_npm` (bernilai `true` secara bawaan agar NPM tersembunyi dari publik kecuali mahasiswa memilih menampilkannya).
   - Berkas sertifikat PDF tetap 100% privat dan hanya bisa diakses oleh pemilik dan admin.
4. **Periode akademik global dan daftar Prodi terstandar:**
   - Setiap entri menyimpan `academic_term` global (misalnya `2026-ganjil` atau `2025-genap`) di samping `semester_index` pribadi (semester ke berapa bagi mahasiswa tersebut) agar filter Leaderboard semester berjalan konsisten lintas angkatan.
   - Pilihan Fakultas dan Program Studi memakai daftar terstandar USK pada `src/domain/skpi/prodi.ts` (kode dan nama resmi) agar filter Prodi di Leaderboard tidak pecah akibat perbedaan ejaan ketikan.
5. **Lupa password dan sengketa NPM (v1 tanpa server email):**
   - Halaman Login menampilkan kontak admin resmi (diatur lewat variabel lingkungan) bagi mahasiswa yang lupa password atau mendapati NPM-nya sudah dipakai akun lain.
   - Panel Admin (`PR-8`) menyediakan alat membuat kode reset password sementara (berlaku terbatas dan sekali pakai) serta alat koreksi atau pembebasan NPM sengketa, dengan semua aksi tercatat di log moderasi.
6. **Penyimpanan berkas fleksibel (`StorageAdapter`):**
   - Akses penyimpanan PDF dibungkus antarmuka `StorageAdapter` (`put`, `get`, `delete`) dengan dua implementasi: `R2StorageAdapter` (Cloudflare R2) dan `SupabaseStorageAdapter` (gratis 1 GB tanpa kartu), dipilih lewat variabel lingkungan `STORAGE_PROVIDER=r2|supabase`. Jika akun Cloudflare meminta kartu saat aktivasi R2, pengubahan cukup dilakukan di pengaturan lingkungan tanpa membongkar kode fitur.

## Pilihan teknologi dan aturan yang tetap berlaku

1. Aplikasi web memakai Next.js App Router dengan TypeScript dan adaptor `@opennextjs/cloudflare` (`wrangler.jsonc`, `open-next.config.ts`).
2. Database memakai Cloudflare D1 dengan Drizzle ORM (`drizzle.config.ts`, `src/db/schema.ts`, migrasi `drizzle/`).
3. Login mahasiswa menerima email bebas (tidak wajib email kampus) dengan kolom `npm` wajib diisi dan unik di database, serta penetapan 2 admin awal lewat `ADMIN_EMAILS`.
4. Pengujian memakai Vitest untuk tes unit, Wrangler lokal untuk uji D1 dan Worker, dan Playwright untuk uji browser layar HP `375x812` dan desktop.

## Urutan PR dan grafik ketergantungan

```text
PR-1 [selesai] (kerangka proyek, OpenNext Cloudflare, dan alat tes)
  ├── PR-2 [selesai] (katalog 310 jalur dan mesin hitung SKK dasar)
  └── PR-3 [selesai] (skema D1 Drizzle, auth, privasi, cap 150 pending, dan prodi)
        └── PR-4 [selesai] (StorageAdapter R2/Supabase, API kegiatan, bulk draft, dan autocomplete) [bergantung PR-2, PR-3]
              └── PR-5 [selesai fungsional] (UI Landing, Login/Daftar Prodi, Reset Password, dan Pengaturan Privasi) [bergantung PR-3, PR-4]
                    ├── PR-6 [selesai fungsional] (UI Form HP, Bulk Upload ke Draft, dan Asisten Input Official) [bergantung PR-2, PR-4, PR-5]
                    └── PR-7 (UI Leaderboard, Pelacak SKK, dan Lapor Entri) [bergantung PR-2, PR-3, PR-4, PR-5]
                          └── PR-8 (Panel Admin, Reset/Sengketa NPM, dan Checklist Deploy) [bergantung PR-3, PR-4, PR-7]
                                └── PR-9 (Audit dan Redesain UI Menyeluruh) [bergantung PR-5, PR-6, PR-7, PR-8]
```

Pasangan PR yang dapat dikerjakan paralel:

- `PR-6` dan `PR-7` sama-sama bercabang setelah `PR-5` dan menyentuh halaman UI yang terpisah.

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

## PR-2: Katalog resmi dan mesin hitung SKK dasar

- [x] Bergantung pada: `PR-1`
- [x] File yang diubah: `src/domain/skpi/data/skpi-kemungkinan.json`, `src/domain/skpi/catalog.ts`, `src/domain/skpi/calculator.ts`, `src/domain/skpi/types.ts`, `src/domain/skpi/__tests__/calculator.test.ts`, `scripts/verify-skpi-catalog.mjs`
- [x] Perubahan: mengimpor 310 jalur resmi dari `skpi-kemungkinan.json` ke tipe yang terstruktur berdasarkan ID resmi (`kategori`, `bidang_id`, `kegiatan_id`, `tingkat_id`, `partisipasi_id`, termasuk membedakan duplikat `partisipasi_id` 237 dan 252), lalu menulis fungsi hitung murni untuk poin Leaderboard (`simulation` 0%, `pending` `Math.floor(bobot * 0.5)`, `verified` 100%, `rejected` 0%), predikat S1 dan D3, kelengkapan 3 kegiatan wajib, syarat ajukan transkrip minimal 100 poin, dan peringatan masa berlaku bukti 2 semester.
- [x] Hasil yang terlihat: mesin hitung mengembalikan bobot resmi, poin Leaderboard sesuai status verifikasi, daftar kekurangan kegiatan wajib, dan peringatan kedaluwarsa untuk setiap entri.
- [x] Verifikasi:
  - [x] Unit: `npx vitest run src/domain/skpi` menguji seluruh 310 jalur katalog, pembulatan bobot 50% untuk status `pending`, batas predikat S1 dan D3, keunikan kunci `partisipasi_id` 237 vs 252, dan batas 2 semester (9 tes lulus).
  - [x] Live: jalankan skrip cek CLI `node scripts/verify-skpi-catalog.mjs` terhadap `src/domain/skpi/catalog.ts` untuk memastikan tepat 3 item Wajib dan 307 item Pilihan terbaca tanpa kehilangan satu pun baris dari `skpi-kemungkinan.json` (lulus, 0 hilang, 0 beda bobot).
  - [x] Perf: ukur waktu hitung total dan predikat untuk 1.000 entri di `calculator.test.ts` dan `scripts/verify-skpi-catalog.mjs`; hasil terukur 7 putaran adalah min `0,391 ms`, median `0,492 ms`, max `1,855 ms` (0 error, jauh di bawah batas 50 ms).

## PR-3: Skema D1 Drizzle, autentikasi, privasi, dan aturan audit (revisi selesai di `feat/pr-3-db-auth`)

Bagian fondasi awal dan revisi audit di bawah sudah selesai dibangun pada branch `feat/pr-3-db-auth`, siap ditinjau sebelum di-merge ke `main`:

- [x] Fondasi awal (sudah selesai): skema 6 tabel Drizzle (`users`, `sessions`, `activity_entries`, `proof_files`, `entry_reports`, `moderation_logs`), migrasi `drizzle/0000_certain_peter_quill.sql`, autentikasi email bebas dengan `npm` wajib unik, role `admin` dari `ADMIN_EMAILS`, rute `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`, 20 tes lulus, uji live `401`/`201`/`409`/`200`, dan perf kueri `users.id` bermedian `10,1 ms`.
- [x] Bergantung pada: `PR-1`, `PR-2`
- [x] File yang ditambah atau diubah untuk revisi audit: `src/domain/skpi/prodi.ts`, `src/domain/skpi/types.ts`, `src/domain/skpi/calculator.ts`, `src/domain/skpi/__tests__/calculator.test.ts`, `scripts/verify-skpi-catalog.mjs`, `src/db/schema.ts`, `drizzle/0001_known_captain_midlands.sql`, `drizzle/meta/*`, `src/lib/auth.ts`, `src/app/api/auth/register/route.ts`, `src/app/api/auth/privacy/route.ts`, `src/app/api/auth/reset-password/route.ts`, `src/lib/__tests__/auth.test.ts`, `wrangler.jsonc`, `cloudflare-env.d.ts`
- [x] Perubahan revisi audit:
  1. Tambah `src/domain/skpi/prodi.ts` berisi daftar resmi 12 Fakultas dan Program Studi S1/D3 USK terstandar serta validasi `prodiCode`.
  2. Perbarui `src/domain/skpi/types.ts` dan `calculator.ts` untuk mendukung status `draft` (0 poin), cap poin `pending` maksimal `150` per mahasiswa untuk Leaderboard, serta pembekuan poin `pending` jika `pendingBlocked === true` (3 kali ditolak admin).
  3. Perbarui `src/db/schema.ts` dan buat migrasi SQL kedua (`0001_known_captain_midlands.sql`): tambah kolom `prodi_code`, `is_anonymous_name` (default `false`), `hide_npm` (default `true`), `rejection_count` (default `0`), `pending_blocked` (default `false`) pada `users`; tambah status `draft` dan kolom `academic_term` pada `activity_entries`; tambah tabel `password_reset_tokens` (`id`, `user_id`, `token_hash`, `created_by_admin_id`, `expires_at`, `used_at`, `created_at`).
  4. Perbarui `register` agar memvalidasi `prodiCode` terhadap `prodi.ts` dan menyimpan nilai default privasi (`hideNpm: true`), tambah `PATCH /api/auth/privacy` untuk mengubah `isAnonymousName` dan `hideNpm`, dan tambah `POST /api/auth/reset-password` memakai token reset yang dibuat admin.
- [x] Hasil yang terlihat: mahasiswa dapat mendaftar dengan Prodi USK terstandar, mengubah mode nama anonim dan sembunyikan NPM, mereset password memakai token dari admin, dan poin `pending` di atas 150 atau milik akun berpenalti otomatis tertahan.
- [x] Verifikasi revisi audit:
  - [x] Unit: `npm test` menguji batas cap 150 poin `pending`, pembekuan 3 kali penolakan, status `draft`, validasi `prodiCode`, perubahan privasi, dan reset password berbasis token (30 tes lulus di 3 file).
  - [x] Live: jalankan `npm run db:migrate:local` (`0001_known_captain_midlands.sql` terpasang bersih), jalankan `npm run build:cf` (sukses), lalu uji di Wrangler lokal: tolak `prodiCode` tidak dikenal (`400`), daftar dengan `prodiCode` valid (`201`, `hideNpm: true`, `isAnonymousName: false`), ubah privasi via `PATCH /api/auth/privacy` (`200`), dan cek `GET /api/auth/me` menampilkan `hideNpm: true` dan `isAnonymousName: true`.
  - [x] Perf: ulangi pengukuran 7 putaran `GET /api/auth/me` setelah kolom baru ditambahkan di D1 lokal (1 warmup + 7 run, 0 error); hasil terukur lewat `curl` adalah min `11,2 ms`, median `13,6 ms`, max `21,4 ms` (waktu server Wrangler `10` sampai `19 ms`), di bawah batas 50 ms.

## PR-4: StorageAdapter, API kegiatan, bulk upload ke draft, dan autocomplete

- [x] Bergantung pada: `PR-2`, `PR-3`
- [x] File yang diubah: `cloudflare-env.d.ts`, `wrangler.jsonc`, `src/db/schema.ts`, `drizzle/0002_milky_falcon.sql`, `drizzle/meta/*`, `src/lib/storage/types.ts`, `src/lib/storage/r2.ts`, `src/lib/storage/supabase.ts`, `src/lib/storage/index.ts`, `src/domain/skpi/calculator.ts`, `src/domain/skpi/__tests__/calculator.test.ts`, `src/lib/auth.ts`, `src/lib/activities.ts`, `src/app/api/activities/route.ts`, `src/app/api/activities/[id]/route.ts`, `src/app/api/uploads/route.ts`, `src/app/api/uploads/bulk-draft/route.ts`, `src/app/api/autocomplete/route.ts`, `src/app/api/activities/__tests__/activities.test.ts`, `src/app/api/activities/__tests__/activities.d1.test.ts`
- [x] Perubahan:
  1. Bangun `StorageAdapter` (`put`, `get`, `delete`) dengan implementasi `R2StorageAdapter` (binding `PROOFS_BUCKET`) dan `SupabaseStorageAdapter` (REST API memakai `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET`), dipilih lewat `STORAGE_PROVIDER`, dilengkapi pengaman path traversal (`assertSafeStorageKey` dan validasi bucket/ID).
  2. Buat endpoint `GET/POST /api/activities` dan `GET/PATCH/DELETE /api/activities/[id]` untuk membuat, melengkapi entri `draft` secara eksplisit (mengedit teks `draft` tanpa `trustStatus` tetap menjaga status `draft`), memblokir perubahan status langsung pada entri `rejected` (`409`), menghapus beserta berkasnya tanpa meninggalkan yatim bila storage gagal (`500`), memecah kueri `attachProofs` di batas 80 ID agar aman dari limit 100 parameter D1, dan menandai `sudahInputResmi`, dengan validasi `namaKegiatan`, `lokasi` maks 490 karakter, `tahunAjaran`, `academicTerm`, `semesterIndex`, serta ID katalog resmi.
  3. Buat endpoint unggah berkas `POST /api/uploads` (multi-PDF maks 1 MB untuk 1 kegiatan) dan `POST /api/uploads/bulk-draft` (unggah banyak PDF sekaligus yang langsung membuat 1 entri `draft` per PDF dengan saran `namaKegiatan` dari nama file), lengkap dengan validasi MIME PDF berparameter, ekstensi `.pdf`, header `%PDF-`, rollback penuh (termasuk saat pembaruan status pasca-unggah gagal), respons JSON `500` terstruktur saat error storage/DB, serta indeks unik `(user_id, sha256)` lewat migrasi `0002_milky_falcon.sql` untuk mencegah unggah duplikat paralel (`409`).
  4. Buat endpoint `GET /api/autocomplete` untuk menyarankan `namaKegiatan` dan `lokasi` dari entri non-draft yang sudah ada.
- [x] Hasil yang terlihat: mahasiswa dapat menyimpan entri simulasi tanpa bukti, mengunggah banyak PDF sekaligus menjadi banyak draft kegiatan atau banyak lampiran pada 1 kegiatan, mendapat saran ketik otomatis, dan terlindung dari duplikasi paralel maupun bug D1/state-machine hasil audit `/interrogate`.
- [x] Verifikasi:
  - [x] Unit & Regresi D1/R2: `npm test` (5 file, 51 tes lulus: `health/route.test.ts` 1, `calculator.test.ts` 16, `auth.test.ts` 14, `activities.test.ts` 10, dan `activities.d1.test.ts` 10 terhadap D1 + R2 Wrangler asli via `getPlatformProxy` yang berbalik dari 9 gagal menjadi 10 lulus setelah perbaikan 9 temuan audit).
  - [x] Live: `npm run db:migrate:local` bersih (`0002_milky_falcon.sql` terpasang), `npm run build:cf` sukses, dan di Wrangler lokal (D1 + R2 lokal) terukur `401` tanpa login, `POST /api/uploads/bulk-draft` dengan 3 PDF (`201`, 3 draft), `PATCH /api/activities/[id]` melengkapi 1 draft menjadi `pending` bobot `120` (`200`), `POST /api/activities` + `POST /api/uploads` dengan 2 PDF (`201`, 2 bukti, status `pending`), penolakan MIME non-PDF (`400`), tanpa header `%PDF-` (`400`), file > 1 MB (`400`), duplikat `sha256` (`409`), serta `GET /api/autocomplete` mengembalikan entri yang baru dibuat (`200`).
  - [x] Perf: uji `GET /api/autocomplete?q=Lomba` dengan 1.000 baris data uji di D1 lokal (1 pemanasan `42,01 ms` + 7 putaran terukur, 0 error): min `10,73 ms`, median `12,11 ms`, p95 `15,24 ms`, max `15,24 ms` (jauh di bawah batas 150 ms).

## PR-5: UI Landing, Login, Daftar Prodi, Reset Password, dan Pengaturan Privasi

- [x] Bergantung pada: `PR-3`, `PR-4`
- [x] File yang diubah: `src/lib/auth-forms.ts`, `src/lib/__tests__/auth-forms.test.ts`, `src/app/globals.css`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/login/page.tsx`, `src/app/register/page.tsx`, `src/app/reset-password/page.tsx`, `src/app/settings/page.tsx`, `src/components/Navbar.tsx`, `src/components/LoginForm.tsx`, `src/components/RegisterForm.tsx`, `src/components/ResetPasswordForm.tsx`, `src/components/SettingsClient.tsx`, `tests/e2e/auth-and-privacy.spec.ts`
- [x] Perubahan: membangun halaman utama pengenalan Skapi dengan tautan cepat ke Leaderboard dan Daftar, halaman Login (disertai kotak panduan hubungi kontak admin resmi untuk lupa password dan sengketa NPM), halaman Daftar (email bebas, password, NPM wajib unik, dropdown pencarian Prodi USK, angkatan, jenjang `S1` atau `D3`), halaman Reset Password memakai token dari admin, serta halaman Pengaturan Privasi dengan saklar `Samarkan nama di Leaderboard` dan `Sembunyikan NPM dari publik`.
- [x] Hasil yang terlihat: mahasiswa baru bisa mendaftar dari HP (`375x812`) maupun desktop, masuk akun, dan mengatur sendiri apakah namanya disamarkan atau NPM disembunyikan di Leaderboard.
- [x] Verifikasi:
  - [x] Unit: `npm test` (6 file, 62 tes lulus, termasuk 11 tes baru di `src/lib/__tests__/auth-forms.test.ts` untuk pencarian Prodi, validasi form, pratinjau anonim, dan pemetaan error Indonesia).
  - [x] Live: tes Playwright di viewport `375x812` (`4 passed`, 2,7 dtk) dan `desktop` (`4 passed`, 2,4 dtk) pada Wrangler lokal (`127.0.0.1:8787`) mencakup Landing tanpa overflow horizontal, alur daftar via `/register` -> ubah `Samarkan nama di Leaderboard` di `/settings` -> reload -> keluar -> penolakan NPM duplikat -> login ulang lewat `/login`, serta penolakan token tidak valid di `/reset-password`. Build `npm run build:cf` sukses.
  - [x] Perf: pengukuran Largest Contentful Paint pada `/register` di Chromium headless terhadap preview Wrangler lokal mencatat `84 ms` (mobile `375x812`) dan `76 ms` (desktop), jauh di bawah batas 2,5 detik (`2500 ms`).
  - [x] Gerbang review: fungsionalitas disetujui operator; audit visual dan redesain menyeluruh dipindahkan ke `PR-9`.

## PR-6: UI Form HP, Bulk Upload ke Draft, dan Asisten Input Official

- [x] Bergantung pada: `PR-2`, `PR-4`, `PR-5`
- [x] File yang diubah: `src/lib/activity-forms.ts`, `src/lib/__tests__/activity-forms.test.ts`, `src/components/RubricPicker.tsx`, `src/components/BulkUploadZone.tsx`, `src/components/AutocompleteTextField.tsx`, `src/components/ActivityNewForm.tsx`, `src/components/BulkDraftWorkspace.tsx`, `src/components/OfficialAssistantClient.tsx`, `src/components/Navbar.tsx`, `src/app/globals.css`, `src/app/activities/new/page.tsx`, `src/app/activities/bulk/page.tsx`, `src/app/assistant/page.tsx`, `tests/e2e/submit-and-assistant.spec.ts`
- [x] Perubahan: membangun helper klien murni `activity-forms.ts`, `RubricPicker` (rantai dropdown resmi `Kategori`, `Tahun Sertifikat`, `Bidang`, `Kegiatan`, `Tingkat`, `Partisipasi` termasuk membedakan dua baris `Ketua` ID `237` dan `252`, plus cari cepat), `BulkUploadZone` (validasi PDF maks 1 MB), tautan navigasi di `Navbar`, form ramah HP `/activities/new` (autocomplete + multi-PDF), halaman `/activities/bulk` (unggah banyak PDF ke daftar draft lalu lengkapi dengan `academicTerm` dan kirim ke `pending`), dan halaman `/assistant` (kolom salin sesuai urutan `krs.usk.ac.id/skpi`, syarat penandatangan Tabel 2.1, serta checklist `Sudah disetor`).
- [x] Hasil yang terlihat: mahasiswa di layar HP maupun desktop dapat mengunggah banyak sertifikat sekaligus menjadi draft, melengkapinya tanpa membaca PDF panduan, dan menyalin setiap kolom ke web resmi kampus.
- [x] Verifikasi:
  - [x] Unit: `npm test` (7 file, 69 tes lulus, termasuk 7 tes baru di `src/lib/__tests__/activity-forms.test.ts` untuk rantai dropdown `RubricPicker`, dua baris `Ketua` ID `237` dan `252`, validasi PDF batas pas `1.048.576` vs `1.048.577` byte, dan urutan kolom `Daftar-Kolom-SKPI.md`).
  - [x] Live: `npm run typecheck`, `npm run db:migrate:local`, dan `npm run build:cf` lulus; tes Playwright (`tests/e2e/submit-and-assistant.spec.ts` dan `auth-and-privacy.spec.ts`, 14 lulus dalam 6,9 dtk di viewport `375x812` dan `desktop`) terhadap Wrangler lokal membuktikan unggah 2 PDF jadi 2 draft -> lengkapi draft 1 (ID `252` dan `2026-ganjil`) -> buka `/assistant` -> salin `Nama Kegiatan` dan `Lokasi Kegiatan` ke clipboard -> centang `Sudah disetor` bertahan setelah reload, serta form `/activities/new` menolak PDF > 1 MB dan mengirim multi-PDF.
  - [x] Perf: pengukuran Largest Contentful Paint pada `/activities/new` di Chromium headless terhadap preview Wrangler lokal mencatat `240 ms` (viewport `375x812`) dan `96 ms` (`desktop`), di bawah batas `2500 ms`.
  - [x] Gerbang review: fungsionalitas disetujui operator; audit visual dan redesain menyeluruh tetap dijadwalkan di `PR-9`.

## PR-7: UI Leaderboard, Pelacak SKK Pribadi, dan Lapor Entri

- [ ] Bergantung pada: `PR-2`, `PR-3`, `PR-4`, `PR-5`
- [ ] File yang diubah: `src/app/leaderboard/page.tsx`, `src/app/dashboard/page.tsx`, `src/app/api/leaderboard/route.ts`, `src/app/api/reports/route.ts`, `tests/e2e/leaderboard.spec.ts`
- [ ] Perubahan: membangun halaman **Leaderboard** publik (menampilkan `verified` 100% dan `pending` 50% berlabel `Menunggu Verifikasi` dengan batas maks 150 poin `pending` aktif per mahasiswa dan pembekuan akun berpenalti 3 kali ditolak; filter `academicTerm` global, Fakultas/Prodi terstandar, angkatan, dan semua waktu; menghormati `isAnonymousName` dan `hideNpm`), halaman **Dasbor SKK Pribadi** (`/dashboard`: perbandingan poin terverifikasi, poin menunggu, total simulasi, progres menuju `125`/semester dan `1000` S1 atau `750` D3, kelengkapan 3 wajib, syarat ajukan transkrip, serta peringatan 2 semester), dan tombol lapor entri publik tanpa membocorkan file bukti.
- [ ] Hasil yang terlihat: mahasiswa melihat peringkat adil yang menjaga privasi nama atau NPM sesuai pengaturannya, memantau target SKK pribadi, dan melaporkan entri mencurigakan tanpa bisa melihat file sertifikat orang lain.
- [ ] Verifikasi:
  - [ ] Unit: `npx vitest run` memverifikasi cap `pending` 150 poin, pembekuan akun 3x tolak, penyamaran nama saat `isAnonymousName: true`, penyembunyian NPM saat `hideNpm: true`, filter `academicTerm` dan `prodiCode`, serta ketiadaan URL atau kunci penyimpanan berkas pada respons JSON `/api/leaderboard`.
  - [ ] Live: tes Playwright menyiapkan 3 mahasiswa (simulasi saja, `pending` di atas cap 150 poin dengan nama anonim + `hideNpm: true`, dan `verified` dengan NPM tampil), memverifikasi peringkat dan tampilan privasi di `/leaderboard`, lalu mengirim laporan pada satu entri publik.
  - [ ] Perf: ukur `GET /api/leaderboard` dengan 5.000 baris entri di D1 lokal (1 warmup + 7 run); gagal jika p95 melebihi 200 ms.
  - [ ] Gerbang review: menunggu review UI dari operator sebelum merge.

## PR-8: Panel Admin, Reset Password/Sengketa NPM, dan Checklist Deploy

- [ ] Bergantung pada: `PR-3`, `PR-4`, `PR-7`
- [ ] File yang diubah: `src/app/admin/queue/page.tsx`, `src/app/admin/users/page.tsx`, `src/app/api/admin/queue/route.ts`, `src/app/api/admin/moderate/route.ts`, `src/app/api/admin/proofs/[id]/route.ts`, `src/app/api/admin/users/reset-token/route.ts`, `src/app/api/admin/users/npm/route.ts`, `tests/e2e/admin-moderation.spec.ts`, `DEPLOY.md`
- [ ] Perubahan: membangun antrean moderasi admin (memprioritaskan entri terlapor, `>= 50 SKK`, tingkat Nasional atau Internasional, akun berbendera penalti 3x, dan sampel acak entri `pending`), pratinjau PDF lewat `StorageAdapter` khusus role `admin`, aksi setuju (`verified` 100%) atau tolak (`rejected` 0% plus tambah `rejectionCount` dan set `pendingBlocked` bila mencapai 3), alat admin di `/admin/users` untuk membuat token reset password sementara dan mengoreksi atau membebaskan NPM sengketa (semua tercatat di `moderation_logs`), serta panduan `DEPLOY.md` berisi langkah login Wrangler, buat D1 remote, isi `ADMIN_EMAILS`, cek aktivasi R2 atau setup Supabase Storage, dan deploy produksi.
- [ ] Hasil yang terlihat: dua admin awal dapat memverifikasi bukti, membekukan pelaku spam secara otomatis pada penolakan ke-3, membantu mahasiswa yang lupa password atau salah ketik NPM, dan memiliki panduan deploy siap pakai.
- [ ] Verifikasi:
  - [ ] Unit: menguji prioritas antrean admin, penolakan non-admin dengan HTTP 403, pemicuan `pendingBlocked` tepat pada penolakan ke-3, pembuatan token reset password sekali pakai, dan pembaruan NPM unik oleh admin.
  - [ ] Live: tes Playwright login sebagai admin, membuka `/admin/queue`, meninjau berkas PDF dari penyimpanan lokal, menyetujui 1 entri (skor naik ke 100% di `/leaderboard`), menolak 1 entri terlapor, lalu membuat token reset di `/admin/users` dan menggunakannya di `/reset-password`.
  - [ ] Perf: ukur `GET /api/admin/queue` dengan 5.000 entri di D1 lokal (1 warmup + 7 run); gagal jika p95 melebihi 250 ms.
  - [ ] Gerbang review: menunggu review UI dari operator sebelum merge.

## PR-9: Audit dan Redesain UI Menyeluruh

- [ ] Bergantung pada: `PR-5`, `PR-6`, `PR-7`, `PR-8`
- [ ] File yang diubah: `src/app/globals.css`, `src/app/layout.tsx`, `src/components/*`, dan seluruh halaman di `src/app/**/page.tsx` serta `tests/e2e/*.spec.ts` yang terdampak pembaruan tampilan
- [ ] Perubahan:
  1. Melakukan audit menyeluruh antarmuka, salinan teks bahasa Indonesia, navigasi HP (`375x812`) dan desktop, serta hierarki visual pada semua halaman dari PR-5 sampai PR-8 (Landing, Auth/Privasi, Form/Bulk Upload/Asisten, Leaderboard/Dasbor, dan Panel Admin).
  2. Membangun 2 sampai 3 prototipe arah visual untuk dibandingkan bersama operator sebelum menerapkan satu sistem desain yang seragam di seluruh aplikasi tanpa mengubah kontrak API maupun aturan domain.
  3. Memperbaiki detail keterbacaan, konsistensi komponen, status umpan balik, serta tampilan kartu dan tabel agar siap rilis publik.
- [ ] Hasil yang terlihat: seluruh halaman Skapi memiliki identitas visual dan pengalaman pengguna yang konsisten, rapi di HP maupun desktop, serta tetap menjaga seluruh fitur PR-1 sampai PR-8 berjalan utuh.
- [ ] Verifikasi:
  - [ ] Unit: `npm test` dan `npm run typecheck` lulus penuh tanpa regresi logika.
  - [ ] Live: seluruh rangkaian tes Playwright (`tests/e2e/*.spec.ts`) pada viewport `375x812` dan `desktop` lulus terhadap preview Wrangler lokal serta tangkapan layar semua halaman ditinjau ulang.
  - [ ] Perf: `npm run build:cf` berhasil dan pengukuran Largest Contentful Paint pada halaman utama, `/register`, `/activities/new`, serta `/leaderboard` tetap di bawah `2,5` detik.
  - [ ] Gerbang review: menunggu review final UI hasil redesain dari operator sebelum merge.
