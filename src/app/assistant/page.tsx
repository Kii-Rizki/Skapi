import { OfficialAssistantClient } from "@/components/OfficialAssistantClient";

export default function AssistantPage() {
  return (
    <div className="stack-lg">
      <section className="card stack-md">
        <div className="stack-sm">
          <span className="eyebrow">Panduan Setor ke Portal Kampus</span>
          <h1>Asisten Input Official SKPI</h1>
          <p className="muted">
            Salin setiap kolom sesuai urutan form resmi USK, periksa syarat
            penandatangan bukti (Tabel 2.1), lalu tandai kegiatan yang sudah
            kamu setor.
          </p>
        </div>

        <div className="actions-row">
          <a
            href="https://krs.usk.ac.id/skpi"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
          >
            Buka Portal Resmi krs.usk.ac.id/skpi
          </a>
        </div>
      </section>

      <OfficialAssistantClient />
    </div>
  );
}
