import { ActivityNewForm } from "@/components/ActivityNewForm";

export default function NewActivityPage() {
  return (
    <div className="stack-lg">
      <section className="card stack-sm">
        <span className="eyebrow">Pencatatan SKK &amp; SKPI</span>
        <h1>Catat Kegiatan SKPI</h1>
        <p className="muted">
          Pilih rubrik resmi SKPI (Wajib atau Pilihan), isi detail kegiatan, dan
          lampirkan berkas sertifikat PDF maksimal 1 MB per file.
        </p>
      </section>

      <ActivityNewForm />
    </div>
  );
}
