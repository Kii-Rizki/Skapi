# Daftar Kolom Resmi — Input SKPI (krs.usk.ac.id/skpi)

Sumber: halaman `https://krs.usk.ac.id/skpi` → tombol **Input SKPI** → modal **Input Data SKPI**.
Diuji pada akun mahasiswa yang sedang login (11 Des 2026). Tidak ada data yang dikirim/disimpan.

## Alur input

1. Klik **Input SKPI**
2. Pilih **Kategori SKPI** → `Wajib` atau `Pilihan`
3. Form muncul sesuai kategori (dimuat via AJAX: `/skpi/form-wajib`, `/skpi/form-pilihan`)
4. Isi kolom, unggah berkas, klik **Simpan** → POST `/skpi/store-wajib` atau `/skpi/store-pilihan`

## A. Form SKPI WAJIB (`/skpi/store-wajib`, id form `form-skpi-wajib`)

| # | Label kolom | name | Tipe | Wajib | Isi / aturan |
|---|---|---|---|---|---|
| 1 | Kategori SKPI | `kategori` | select | ya | Wajib / Pilihan (hanya pemilih form, tidak dikirim) |
| 2 | Tahun Sertifikat | `tahun_ajaran` | select (select2) | ya | `2025`, `2026` |
| 3 | Kegiatan | `id_kegiatan` | select (select2) | ya | `1` Pakarmaru Universitas · `2` Pakarmaru Fakultas · `3` Pembinaan Karakter |
| 4 | Partisipasi | `partisipasi` | select (select2 + AJAX) | ya | Diambil dari `/skpi/get-master-wajib/{id_kegiatan}` → saat ini hanya **Peserta** |
| 5 | Berkas Sertifikat | `file[]` | file (multiple) | ya | PDF, maks **1 MB**; nama field ikut `dasar_penilaian[]` |
| 6 | Lokasi Kegiatan | `lokasi` | textarea | ya | maks 490 karakter |
| — | (hidden) | `_token`, `bobot`, `id_master_wajib`, `dasar_penilaian[]`, `ket_dasar_penilaian[]` | hidden | — | bobot & id master diisi otomatis dari pilihan Partisipasi |

Bobot otomatis: Pakarmaru Universitas = 10, Pakarmaru Fakultas = 10, Pembinaan Karakter = 30.

## B. Form SKPI PILIHAN (`/skpi/store-pilihan`, id form `form-skpi-pilihan`)

| # | Label kolom | name | Tipe | Wajib | Isi / aturan |
|---|---|---|---|---|---|
| 1 | Kategori SKPI | `kategori` | select | ya | pemilih form |
| 2 | Tahun Sertifikat | `tahun_ajaran` | select (select2) | ya | `2025`, `2026` |
| 3 | Nama Kegiatan | `nama_kegiatan` | text | ya | placeholder: `contoh: Panitia Pakarmaru` |
| 4 | Kegiatan Bidang | `id_bidang` | select (select2) | ya | 8 pilihan (lihat katalog) |
| 5 | Kegiatan | `id_pilihan` | select (select2 + AJAX `/skpi/get-pilihan`) | ya | tergantung Bidang |
| 6 | Tingkat | `id_tingkat` | select (select2 + AJAX `/skpi/get-tingkat`) | ya | tergantung Kegiatan |
| 7 | Partisipasi/Prestasi/Jabatan | `id_partisipasi` | select (select2 + AJAX `/skpi/get-prestasi`) | ya | tergantung Tingkat; bobot tampil di opsi |
| 8 | Berkas (Sertifikat/SK/SP) | `file[]` | file (multiple) | ya | PDF, maks 1 MB |
| 9 | Lokasi Kegiatan | `lokasi` | textarea | ya | maks 490 karakter |
| — | (hidden) | `_token`, `bobot`, `id_master_pilihan`, `dasar_penilaian[]`, `ket_dasar_penilaian[]` | hidden | — | bobot otomatis |

## C. Kolom tabel daftar SKPI

**Daftar SKPI Wajib**

| No | Status | Tanggal Pengajuan | Kegiatan / Tahun Sertifikat | Partisipasi / Bobot SKP | Lokasi | Berkas | Aksi |
|---|---|---|---|---|---|---|---|

**Daftar SKPI Pilihan**

| No | Status | Tanggal Pengajuan | Nama Kegiatan / Tahun Ajaran | Kegiatan Bidang | Kegiatan / Tingkat | Partisipasi / Bobot SKP | Lokasi | Berkas | Aksi |
|---|---|---|---|---|---|---|---|---|---|

Status yang tampil: `disetujui` (juga ada mekanisme `ditolak` / menunggu — kegiatan ditolak tidak dihitung ke total bobot).

## D. Katalog opsi resmi

### D.1 Kegiatan Bidang (8)
1. Kegiatan Keterlibatan dalam Organisasi
2. Kepemimpinan dan Pengembangan Softskills
3. Keterlibatan dalam Kegiatan/Acara/Perlombaan
4. Keterlibatan dalam Hibah Pengabdian, Penelitian, Entrepreneurship
5. Menghasilkan Publikasi Ilmiah
6. Menjadi Delegasi pada Forum Kemahasiswaan dan Forum Ilmiah
7. Mengikuti Program Kreativitas Mahasiswa (PKM)/Lainnya
8. Memperoleh Sertifikat Kompetensi

### D.2 Kegiatan per Bidang (`/skpi/get-pilihan`)
| Bidang | Kegiatan (id) |
|---|---|
| 1 | Pengurus Organisasi Intrakampus (1) · Pengurus Organisasi Ekstrakampus (2) |
| 2 | Mengikuti Pelatihan Kepemimpinan atau Pelatihan Softskills Lainnya (3) |
| 3 | Menjadi Juara Lomba/Kompetisi (7) · Menjadi Panitia Kegiatan (offline/hybrid) (4) · Menjadi Panitia Kegiatan (Online/daring) (5) · Menjadi Peserta Kegiatan Luring (6) |
| 4 | Penerima Hibah Penelitian (8) · Hibah Pengabdian (9) · Hibah Entrepreneurship (10) |
| 5 | Publikasi Jurnal Ilmiah (11) · Prosiding/Bookchapter (12) · HKI (13) · Karya tulis lainnya (14) |
| 6 | Delegasi Forum Kemahasiswaan (15) · Delegasi Forum Ilmiah (16) |
| 7 | Menyusun Proposal PKM (17) |
| 8 | Memperoleh Sertifikat Kompetensi (18) |

### D.3 Tingkat per Kegiatan (`/skpi/get-tingkat`)
- Keterlibatan Organisasi (1,2): Internasional, Regional, Nasional, Daerah, Universitas, Fakultas, Prodi/Jurusan
- Pelatihan Softskills (3): Internasional, Nasional, Daerah, Universitas, Fakultas/Prodi/Jurusan
- Juara Lomba (7): Internasional, Nasional, Provinsi/Wilayah, Kabupaten/Kota/Universitas, Fakultas, Prodi/Jurusan
- Panitia/Peserta (4,5,6): Internasional, Nasional, Provinsi/Wilayah, Kabupaten/Kota, Universitas, Fakultas, Prodi/Jurusan
- Hibah (8,9,10): Internasional, Nasional, Daerah, Kabupaten/Kota/Universitas, Tim Hibah Dosen
- Publikasi (11): Terindeks Internasional, Terindeks Nasional, Tidak Terindeks
- Prosiding (12): Terindeks, Tidak Terindeks
- HKI (13): Paten & Paten sederhana, Hak Cipta, Lainnya
- Karya tulis (14): Nasional, Lainnya
- Delegasi (15,16): Internasional, Nasional, Wilayah, Universitas
- PKM (17): Lainnya
- Sertifikat Kompetensi (18): Internasional, Nasional, Regional, Universitas

### D.4 Partisipasi/Prestasi/Jabatan & bobot (`/skpi/get-prestasi`)
Bobot berlipat menurut tingkat. Contoh Juara Lomba:
| Tingkat | Juara 1 | Juara 2 | Juara 3 | Juara lainnya | Finalis | Peserta Terpilih/Delegasi |
|---|---|---|---|---|---|---|
| Internasional | 120 | 100 | 80 | 70 | 50 | 40 |
| Nasional | 100 | 80 | 60 | 50 | 30 | 20 |
| Prodi/Jurusan | 20 | 15 | 10 | 7 | 5 | 3 |

Contoh lain: Sertifikat Kompetensi → Peserta (Internasional 100, Universitas 80). Publikasi Jurnal → Penulis Pertama 120 / Korespondensi 100 / Anggota 80 (terindeks internasional), 60/40/20 (tidak terindeks).

## E. Aturan & validasi
- Berkas: **PDF saja**, **maks 1 MB**, jumlah input berkas mengikuti `dasar_penilaian` (umumnya 1: "Sertifikat" atau "Sertifikat/SK/SP").
- Validasi klien (plugin `validation-skpi.js`) hanya **notEmpty** untuk: wajib → tahun ajaran, kegiatan, partisipasi, lokasi; pilihan → tahun sertifikat, nama kegiatan, lokasi.
- Syarat ajukan Transkrip SKPI: total bobot minimal **100** dan semua kegiatan wajib sudah diinput.
- Total bobot akun saat uji: **3520** (wajib 50 + pilihan 3470).

## F. Hasil uji
| Uji | Hasil |
|---|---|
| Buka halaman & sesi login | OK (sudah login, tidak diminta kredensial) |
| Modal Input SKPI + pilih kategori | OK, form dimuat via AJAX |
| Dropdown Tahun / Bidang / Kegiatan / Tingkat / Partisipasi | OK, opsi resmi termuat (AJAX saat dropdown dibuka) |
| Upload PDF | OK — `uji-skpi.pdf` (398 B) diterima, `required` valid |
| Isi lokasi + bobot otomatis | OK — bobot 30 / id master terisi otomatis |
| Klik Simpan | **tidak dilakukan** (akan membuat data SKPI nyata) |
