"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { AutocompleteTextField } from "@/components/AutocompleteTextField";
import { BulkUploadZone } from "@/components/BulkUploadZone";
import { RubricPicker } from "@/components/RubricPicker";
import {
  ACADEMIC_TERM_OPTIONS,
  CLIENT_MAX_LOKASI_LENGTH,
  CLIENT_MAX_NAMA_KEGIATAN_LENGTH,
  type ClientActivity,
  OFFICIAL_TAHUN_SERTIFIKAT_OPTIONS,
  formatBytesReadable,
  mapActivityApiError,
  validateActivityFormClient,
} from "@/lib/activity-forms";

interface DraftCardProps {
  draft: ClientActivity;
  expanded: boolean;
  onToggleExpand: () => void;
  onDraftUpdated: (updated: ClientActivity) => void;
  onDraftPromoted: (promoted: ClientActivity) => void;
  onDraftDeleted: (deletedId: string, nama: string) => void;
  onError: (message: string) => void;
}

function DraftCard({
  draft,
  expanded,
  onToggleExpand,
  onDraftUpdated,
  onDraftPromoted,
  onDraftDeleted,
  onError,
}: DraftCardProps) {
  const [catalogKey, setCatalogKey] = useState(draft.catalogKey);
  const [tahunAjaran, setTahunAjaran] = useState(draft.tahunAjaran);
  const [academicTerm, setAcademicTerm] = useState(draft.academicTerm);
  const [semesterIndex, setSemesterIndex] = useState(
    String(draft.semesterIndex),
  );
  const [namaKegiatan, setNamaKegiatan] = useState(draft.namaKegiatan);
  const [lokasi, setLokasi] = useState(draft.lokasi);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setCatalogKey(draft.catalogKey);
    setTahunAjaran(draft.tahunAjaran);
    setAcademicTerm(draft.academicTerm);
    setSemesterIndex(String(draft.semesterIndex));
    setNamaKegiatan(draft.namaKegiatan);
    setLokasi(draft.lokasi);
  }, [draft]);

  async function handleSaveOrPromote(targetStatus: "draft" | "pending") {
    onError("");

    if (targetStatus === "pending") {
      const check = validateActivityFormClient({
        catalogKey,
        tahunAjaran,
        academicTerm,
        semesterIndex,
        namaKegiatan,
        lokasi,
      });
      if (!check.ok) {
        onError(check.error);
        return;
      }
    }

    const parsedSemester = Number(semesterIndex);
    if (
      !Number.isInteger(parsedSemester) ||
      parsedSemester < 1 ||
      parsedSemester > 14
    ) {
      onError("Semester ke- harus berupa angka antara 1 hingga 14.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch(`/api/activities/${draft.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          catalogKey,
          tahunAjaran,
          academicTerm,
          semesterIndex: parsedSemester,
          namaKegiatan: namaKegiatan.trim(),
          lokasi: lokasi.trim(),
          trustStatus: targetStatus,
        }),
      });

      const body = (await response.json().catch(() => null)) as {
        activity?: ClientActivity;
        error?: string;
      } | null;

      if (!response.ok || !body?.activity) {
        onError(mapActivityApiError(response.status, body));
        return;
      }

      if (targetStatus === "pending") {
        onDraftPromoted(body.activity);
      } else {
        onDraftUpdated(body.activity);
      }
    } catch {
      onError("Gagal menghubungi server saat menyimpan draft.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    onError("");
    setBusy(true);
    try {
      const response = await fetch(`/api/activities/${draft.id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });

      const body = (await response.json().catch(() => null)) as {
        deletedId?: string;
        error?: string;
      } | null;

      if (!response.ok) {
        onError(mapActivityApiError(response.status, body));
        return;
      }

      onDraftDeleted(draft.id, draft.namaKegiatan);
    } catch {
      onError("Gagal menghubungi server saat menghapus draft.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="draft-card stack-md" data-draft-id={draft.id}>
      <div className="card-header-row">
        <div className="card-title-wrap">
          <div className="actions-row">
            <span className="status-badge status-badge-draft">Draft</span>
            <span className="field-hint">
              Tahun {draft.tahunAjaran} · Semester {draft.semesterIndex}
            </span>
          </div>
          <h3>{draft.namaKegiatan}</h3>
          <p className="field-hint">
            Berkas:{" "}
            {draft.proofs.length > 0
              ? draft.proofs
                  .map(
                    (proof) =>
                      `${proof.originalFilename} (${formatBytesReadable(proof.sizeBytes)})`,
                  )
                  .join(", ")
              : "Tidak ada berkas"}
          </p>
        </div>

        <div className="actions-row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            aria-expanded={expanded}
            onClick={onToggleExpand}
          >
            {expanded ? "Tutup Form" : "Lengkapi Draft"}
          </button>
          <button
            type="button"
            className="btn btn-danger-outline"
            disabled={busy}
            onClick={() => void handleDelete()}
          >
            Hapus Draft
          </button>
        </div>
      </div>

      {expanded && (
        <div className="stack-md">
          <RubricPicker
            idPrefix={`draft-${draft.id}`}
            value={catalogKey}
            onChange={(nextKey) => setCatalogKey(nextKey)}
            tahunAjaran={tahunAjaran}
            onTahunAjaranChange={setTahunAjaran}
            disabled={busy}
          />

          <div className="two-col-grid">
            <div className="field-group">
              <label
                htmlFor={`draft-${draft.id}-academic-term`}
                className="field-label"
              >
                Periode Akademik
              </label>
              <select
                id={`draft-${draft.id}-academic-term`}
                className="input"
                disabled={busy}
                value={academicTerm}
                onChange={(event) => setAcademicTerm(event.target.value)}
              >
                <option value="">-- Pilih Periode Akademik --</option>
                {ACADEMIC_TERM_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label
                htmlFor={`draft-${draft.id}-semester`}
                className="field-label"
              >
                Semester Ke-
              </label>
              <input
                id={`draft-${draft.id}-semester`}
                type="number"
                min={1}
                max={14}
                inputMode="numeric"
                className="input"
                disabled={busy}
                value={semesterIndex}
                onChange={(event) => setSemesterIndex(event.target.value)}
              />
            </div>
          </div>

          <AutocompleteTextField
            id={`draft-${draft.id}-nama`}
            label="Nama Kegiatan"
            field="namaKegiatan"
            value={namaKegiatan}
            onChange={setNamaKegiatan}
            maxLength={CLIENT_MAX_NAMA_KEGIATAN_LENGTH}
            placeholder="Contoh: Hibah Pengabdian Masyarakat Desa"
            disabled={busy}
          />

          <AutocompleteTextField
            id={`draft-${draft.id}-lokasi`}
            label="Lokasi Kegiatan"
            field="lokasi"
            value={lokasi}
            onChange={setLokasi}
            maxLength={CLIENT_MAX_LOKASI_LENGTH}
            multiline
            showCharCount
            placeholder="Contoh: Aceh Besar / Universitas Syiah Kuala"
            disabled={busy}
          />

          <div className="actions-row">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => void handleSaveOrPromote("draft")}
            >
              Simpan Draft
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void handleSaveOrPromote("pending")}
            >
              {busy ? "Mengirim..." : "Kirim ke Menunggu Verifikasi"}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

export function BulkDraftWorkspace() {
  const [authState, setAuthState] = useState<
    "checking" | "authenticated" | "unauthenticated"
  >("checking");
  const [drafts, setDrafts] = useState<ClientActivity[]>([]);
  const [loadingDrafts, setLoadingDrafts] = useState(false);
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [defaultTahunAjaran, setDefaultTahunAjaran] = useState(2026);
  const [defaultSemesterIndex, setDefaultSemesterIndex] = useState("1");
  const [uploading, setUploading] = useState(false);
  const [expandedDraftId, setExpandedDraftId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const fetchDrafts = useCallback(async (signal?: AbortSignal) => {
    setLoadingDrafts(true);
    try {
      const response = await fetch("/api/activities?status=draft", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal,
      });
      if (response.status === 401) {
        if (!signal?.aborted) {
          setAuthState("unauthenticated");
        }
        return;
      }
      const body = (await response.json().catch(() => null)) as {
        activities?: ClientActivity[];
        error?: string;
      } | null;
      if (!response.ok) {
        if (!signal?.aborted) {
          setErrorMessage(mapActivityApiError(response.status, body));
        }
        return;
      }
      if (!signal?.aborted) {
        setDrafts(body?.activities ?? []);
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return;
      }
      if (!signal?.aborted) {
        setErrorMessage("Gagal memuat daftar draft.");
      }
    } finally {
      if (!signal?.aborted) {
        setLoadingDrafts(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function init() {
      try {
        const response = await fetch("/api/auth/me", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) {
          if (!controller.signal.aborted) {
            setAuthState("unauthenticated");
          }
          return;
        }
        if (!controller.signal.aborted) {
          setAuthState("authenticated");
          await fetchDrafts(controller.signal);
        }
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") {
          return;
        }
        if (!controller.signal.aborted) {
          setAuthState("unauthenticated");
        }
      }
    }

    void init();
    return () => controller.abort();
  }, [fetchDrafts]);

  async function handleBulkUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    if (uploadFiles.length === 0) {
      setErrorMessage("Pilih minimal 1 file PDF untuk diunggah ke daftar draft.");
      return;
    }

    const parsedSemester = Number(defaultSemesterIndex);
    if (
      !Number.isInteger(parsedSemester) ||
      parsedSemester < 1 ||
      parsedSemester > 14
    ) {
      setErrorMessage("Semester bawaan harus berupa angka 1 hingga 14.");
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("tahunAjaran", String(defaultTahunAjaran));
      formData.append("semesterIndex", String(parsedSemester));
      for (const file of uploadFiles) {
        formData.append("file", file);
      }

      const response = await fetch("/api/uploads/bulk-draft", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });

      const body = (await response.json().catch(() => null)) as {
        activities?: ClientActivity[];
        error?: string;
      } | null;

      if (!response.ok || !body?.activities) {
        setErrorMessage(mapActivityApiError(response.status, body));
        return;
      }

      setDrafts((prev) => [...body.activities!, ...prev]);
      setUploadFiles([]);
      setStatusMessage(
        `${body.activities.length} berkas PDF berhasil dibuat menjadi draft. Lengkapi satu per satu di bawah.`,
      );
    } catch {
      setErrorMessage("Gagal terhubung ke server saat mengunggah berkas.");
    } finally {
      setUploading(false);
    }
  }

  if (authState === "checking") {
    return (
      <section className="card stack-sm">
        <p className="muted">Memeriksa sesi akun...</p>
      </section>
    );
  }

  if (authState === "unauthenticated") {
    return (
      <section className="card stack-md">
        <h2>Masuk Diperlukan</h2>
        <p className="muted">
          Silakan masuk terlebih dahulu untuk mengunggah banyak sertifikat PDF
          ke daftar draft.
        </p>
        <div className="actions-row">
          <Link href="/login" className="btn btn-primary">
            Masuk ke Akun
          </Link>
          <Link href="/register" className="btn btn-secondary">
            Daftar Akun Baru
          </Link>
        </div>
      </section>
    );
  }

  return (
    <div className="stack-lg">
      <section className="card stack-md">
        <h2>Unggah Banyak PDF Sekaligus</h2>

        {errorMessage && (
          <div role="alert" className="alert-error">
            {errorMessage}
          </div>
        )}

        {statusMessage && (
          <div role="status" className="alert-success stack-sm">
            <span>{statusMessage}</span>
            <div className="actions-row">
              <Link href="/assistant" className="btn btn-soft">
                Buka Asisten Official
              </Link>
            </div>
          </div>
        )}

        <form onSubmit={handleBulkUpload} className="stack-md" noValidate>
          <div className="two-col-grid">
            <div className="field-group">
              <label htmlFor="bulk-default-tahun" className="field-label">
                Tahun Sertifikat Bawaan
              </label>
              <select
                id="bulk-default-tahun"
                className="input"
                disabled={uploading}
                value={defaultTahunAjaran}
                onChange={(event) =>
                  setDefaultTahunAjaran(Number(event.target.value))
                }
              >
                {OFFICIAL_TAHUN_SERTIFIKAT_OPTIONS.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label htmlFor="bulk-default-semester" className="field-label">
                Semester Ke- Bawaan
              </label>
              <input
                id="bulk-default-semester"
                type="number"
                min={1}
                max={14}
                inputMode="numeric"
                className="input"
                disabled={uploading}
                value={defaultSemesterIndex}
                onChange={(event) => setDefaultSemesterIndex(event.target.value)}
              />
            </div>
          </div>

          <BulkUploadZone
            id="bulk-pdf-upload"
            files={uploadFiles}
            onFilesChange={setUploadFiles}
            label="Pilih atau Tarik Beberapa Sertifikat PDF"
            helperText="Setiap 1 file PDF (maks. 1 MB) akan langsung menjadi 1 entri draft dengan saran nama dari nama file."
            disabled={uploading}
          />

          <div className="actions-row">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={uploading}
            >
              {uploading ? "Mengunggah..." : "Unggah ke Daftar Draft"}
            </button>
            <Link href="/activities/new" className="btn btn-secondary">
              Input 1 Kegiatan Lengkap
            </Link>
          </div>
        </form>
      </section>

      <section className="stack-md" aria-labelledby="draft-list-heading">
        <div className="card-header-row">
          <h2 id="draft-list-heading">
            Daftar Draft ({drafts.length})
          </h2>
        </div>

        {loadingDrafts ? (
          <section className="card">
            <p className="muted">Memuat daftar draft...</p>
          </section>
        ) : drafts.length === 0 ? (
          <section className="card stack-sm">
            <p className="muted">
              Belum ada draft tersimpan. Unggah satu atau lebih sertifikat PDF
              di atas untuk memulai.
            </p>
          </section>
        ) : (
          <div className="stack-md">
            {drafts.map((draft) => (
              <DraftCard
                key={draft.id}
                draft={draft}
                expanded={expandedDraftId === draft.id}
                onToggleExpand={() =>
                  setExpandedDraftId((current) =>
                    current === draft.id ? null : draft.id,
                  )
                }
                onDraftUpdated={(updated) => {
                  setDrafts((prev) =>
                    prev.map((item) =>
                      item.id === updated.id ? updated : item,
                    ),
                  );
                  setStatusMessage(
                    `Perubahan draft "${updated.namaKegiatan}" berhasil disimpan.`,
                  );
                }}
                onDraftPromoted={(promoted) => {
                  setDrafts((prev) =>
                    prev.filter((item) => item.id !== promoted.id),
                  );
                  setExpandedDraftId(null);
                  setStatusMessage(
                    `Kegiatan "${promoted.namaKegiatan}" dikirim ke Menunggu Verifikasi (${promoted.bobot} SKK) dan siap disalin di Asisten Official.`,
                  );
                }}
                onDraftDeleted={(deletedId, nama) => {
                  setDrafts((prev) =>
                    prev.filter((item) => item.id !== deletedId),
                  );
                  if (expandedDraftId === deletedId) {
                    setExpandedDraftId(null);
                  }
                  setStatusMessage(`Draft "${nama}" berhasil dihapus.`);
                }}
                onError={(msg) => {
                  setErrorMessage(msg.length > 0 ? msg : null);
                  if (msg.length > 0) {
                    setStatusMessage(null);
                  }
                }}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
