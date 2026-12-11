import { BulkDraftWorkspace } from "@/components/BulkDraftWorkspace";

export default function BulkUploadPage() {
  return (
    <div className="stack-lg">
      <section className="card stack-sm">
        <span className="eyebrow">Mode Cepat Banyak Berkas</span>
        <h1>Bulk Upload PDF ke Draft</h1>
        <p className="muted">
          Unggah banyak sertifikat PDF sekaligus (maksimal 1 MB per file), lalu
          lengkapi rubrik dan periode akademik tiap draft kapan saja.
        </p>
      </section>

      <BulkDraftWorkspace />
    </div>
  );
}
