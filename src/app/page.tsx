import Link from "next/link";

export default function HomePage() {
  return (
    <div className="stack-lg">
      <section className="hero-card stack-md">
        <span className="eyebrow">Universitas Syiah Kuala · SKK &amp; SKPI</span>
        <h1>Pelacak SKK dan Asisten SKPI untuk Mahasiswa USK</h1>
        <p className="hero-subtitle">
          Pantau progres poin SKK menuju target kelulusan lewat Leaderboard
          terverifikasi (poin menunggu verifikasi dihitung 50%), ikuti panduan
          pengisian resmi ke <strong>krs.usk.ac.id/skpi</strong>, dan percepat
          pencatatan berkas lewat bulk upload PDF ke draft.
        </p>

        <div className="actions-row">
          <Link href="/register" className="btn btn-primary">
            Daftar Sekarang
          </Link>
          <Link href="/login" className="btn btn-secondary">
            Masuk Akun
          </Link>
          <Link href="/leaderboard" className="btn btn-soft">
            Lihat Leaderboard
          </Link>
        </div>
      </section>

      <section aria-label="Ringkasan Target SKK" className="stats-strip">
        <div className="stat-tile">
          <div className="stat-value">125 SKK / semester</div>
          <div className="stat-label">Target capaian aktif tiap semester</div>
        </div>
        <div className="stat-tile">
          <div className="stat-value">1.000 SKK S1 / 750 SKK D3</div>
          <div className="stat-label">Batas minimum kelulusan akhir studi</div>
        </div>
        <div className="stat-tile">
          <div className="stat-value">3 kegiatan wajib</div>
          <div className="stat-label">Wajib tuntas sebelum pengajuan SKPI</div>
        </div>
        <div className="stat-tile">
          <div className="stat-value">batas klaim 2 semester</div>
          <div className="stat-label">Jendela klaim resmi kegiatan pilihan</div>
        </div>
      </section>

      <section aria-label="Fitur Utama" className="features-grid">
        <article className="card stack-sm">
          <h2>Leaderboard Terverifikasi</h2>
          <p className="muted">
            Hanya bukti terverifikasi yang mendapat poin penuh 100%. Aktivitas
            berstatus menunggu verifikasi dihitung 50% secara transparan dan
            dibatasi agar tetap adil.
          </p>
        </article>

        <article className="card stack-sm">
          <h2>Asisten Pengisian SKPI</h2>
          <p className="muted">
            Cocokkan kategori kegiatan, tingkat, partisipasi, dan syarat
            penandatangan sebelum menyalin data ke portal resmi{" "}
            <strong>krs.usk.ac.id/skpi</strong>.
          </p>
        </article>

        <article className="card stack-sm">
          <h2>Bulk Upload PDF ke Draft</h2>
          <p className="muted">
            Unggah beberapa sertifikat PDF sekaligus ke daftar draft agar proses
            kelengkapan bukti lebih rapi sebelum diajukan verifikasi.
          </p>
        </article>
      </section>
    </div>
  );
}
