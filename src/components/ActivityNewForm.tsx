"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
import { AutocompleteTextField } from "@/components/AutocompleteTextField";
import { BulkUploadZone } from "@/components/BulkUploadZone";
import { RubricPicker } from "@/components/RubricPicker";
import type { AcademicTerm } from "@/domain/skpi/types";
import {
  ACADEMIC_TERM_OPTIONS,
  CLIENT_MAX_LOKASI_LENGTH,
  CLIENT_MAX_NAMA_KEGIATAN_LENGTH,
  type ClientActivity,
  DEFAULT_ACADEMIC_TERM,
  mapActivityApiError,
  validateActivityFormClient,
} from "@/lib/activity-forms";

export function ActivityNewForm() {
  const [authState, setAuthState] = useState<
    "checking" | "authenticated" | "unauthenticated"
  >("checking");
  const [catalogKey, setCatalogKey] = useState("");
  const [tahunAjaran, setTahunAjaran] = useState(2026);
  const [academicTerm, setAcademicTerm] =
    useState<AcademicTerm>(DEFAULT_ACADEMIC_TERM);
  const [semesterIndex, setSemesterIndex] = useState("1");
  const [namaKegiatan, setNamaKegiatan] = useState("");
  const [lokasi, setLokasi] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [createdActivityId, setCreatedActivityId] = useState<string | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function checkAuth() {
      try {
        const response = await fetch("/api/auth/me", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setAuthState(response.ok ? "authenticated" : "unauthenticated");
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

    void checkAuth();
    return () => controller.abort();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const validation = validateActivityFormClient({
      catalogKey,
      tahunAjaran,
      academicTerm,
      semesterIndex,
      namaKegiatan,
      lokasi,
    });
    if (!validation.ok) {
      setErrorMessage(validation.error);
      return;
    }

    setSubmitting(true);
    try {
      let activityId = createdActivityId;

      if (!activityId) {
        const createResponse = await fetch("/api/activities", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            catalogKey,
            tahunAjaran,
            academicTerm,
            semesterIndex: Number(semesterIndex),
            namaKegiatan: namaKegiatan.trim(),
            lokasi: lokasi.trim(),
          }),
        });

        const createBody = (await createResponse.json().catch(() => null)) as {
          activity?: ClientActivity;
          error?: string;
        } | null;

        if (!createResponse.ok || !createBody?.activity) {
          if (createResponse.status === 401) {
            setAuthState("unauthenticated");
          }
          setErrorMessage(mapActivityApiError(createResponse.status, createBody));
          return;
        }

        activityId = createBody.activity.id;
        setCreatedActivityId(activityId);
      } else {
        const patchResponse = await fetch(`/api/activities/${activityId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            catalogKey,
            tahunAjaran,
            academicTerm,
            semesterIndex: Number(semesterIndex),
            namaKegiatan: namaKegiatan.trim(),
            lokasi: lokasi.trim(),
          }),
        });

        if (!patchResponse.ok) {
          const patchBody = (await patchResponse.json().catch(() => null)) as {
            error?: string;
          } | null;
          setErrorMessage(mapActivityApiError(patchResponse.status, patchBody));
          return;
        }
      }

      if (files.length > 0) {
        const formData = new FormData();
        formData.append("activityEntryId", activityId);
        for (const file of files) {
          formData.append("file", file);
        }

        const uploadResponse = await fetch("/api/uploads", {
          method: "POST",
          credentials: "same-origin",
          body: formData,
        });

        const uploadBody = (await uploadResponse.json().catch(() => null)) as {
          activity?: ClientActivity;
          error?: string;
        } | null;

        if (!uploadResponse.ok || !uploadBody?.activity) {
          setErrorMessage(
            mapActivityApiError(uploadResponse.status, uploadBody),
          );
          return;
        }

        setSuccessMessage(
          `Kegiatan "${uploadBody.activity.namaKegiatan}" berhasil disimpan dengan ${uploadBody.activity.proofs.length} berkas PDF (status: Menunggu Verifikasi, bobot ${uploadBody.activity.bobot} SKK).`,
        );
      } else {
        setSuccessMessage(
          `Kegiatan "${namaKegiatan.trim()}" berhasil disimpan sebagai Simulasi (tanpa berkas PDF). Kamu bisa melampirkan bukti nanti.`,
        );
      }

      setCreatedActivityId(null);
      setCatalogKey("");
      setNamaKegiatan("");
      setLokasi("");
      setFiles([]);
    } catch {
      setErrorMessage("Gagal terhubung ke server. Periksa koneksi internet kamu.");
    } finally {
      setSubmitting(false);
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
          Silakan masuk terlebih dahulu untuk mencatat kegiatan SKPI atau
          mengunggah bukti sertifikat PDF.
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
    <section className="card stack-md">
      {errorMessage && (
        <div role="alert" className="alert-error">
          {errorMessage}
        </div>
      )}

      {successMessage && (
        <div role="status" className="alert-success stack-sm">
          <span>{successMessage}</span>
          <div className="actions-row">
            <Link href="/assistant" className="btn btn-soft">
              Buka Asisten Official
            </Link>
            <Link href="/activities/bulk" className="btn btn-secondary">
              Ke Bulk Upload
            </Link>
          </div>
        </div>
      )}

      {createdActivityId && (
        <div className="info-box">
          <p className="field-hint">
            Kegiatan sudah tercatat sebagai simulasi. Perbaiki atau unggah
            berkas PDF lalu kirim ulang tanpa membuat entri ganda.
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="stack-md" noValidate>
        <RubricPicker
          idPrefix="new-activity"
          value={catalogKey}
          onChange={(nextKey) => setCatalogKey(nextKey)}
          tahunAjaran={tahunAjaran}
          onTahunAjaranChange={setTahunAjaran}
          disabled={submitting}
        />

        <div className="two-col-grid">
          <div className="field-group">
            <label htmlFor="new-academic-term" className="field-label">
              Periode Akademik
            </label>
            <select
              id="new-academic-term"
              className="input"
              disabled={submitting}
              value={academicTerm}
              onChange={(event) =>
                setAcademicTerm(event.target.value as AcademicTerm)
              }
            >
              {ACADEMIC_TERM_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="new-semester-index" className="field-label">
              Semester Ke-
            </label>
            <input
              id="new-semester-index"
              type="number"
              min={1}
              max={14}
              inputMode="numeric"
              className="input"
              disabled={submitting}
              value={semesterIndex}
              onChange={(event) => setSemesterIndex(event.target.value)}
              required
            />
          </div>
        </div>

        <AutocompleteTextField
          id="new-nama-kegiatan"
          label="Nama Kegiatan"
          field="namaKegiatan"
          value={namaKegiatan}
          onChange={setNamaKegiatan}
          maxLength={CLIENT_MAX_NAMA_KEGIATAN_LENGTH}
          placeholder="Contoh: Panitia Pakarmaru atau Lomba Gemastik"
          disabled={submitting}
        />

        <AutocompleteTextField
          id="new-lokasi"
          label="Lokasi Kegiatan"
          field="lokasi"
          value={lokasi}
          onChange={setLokasi}
          maxLength={CLIENT_MAX_LOKASI_LENGTH}
          multiline
          showCharCount
          placeholder="Contoh: Universitas Syiah Kuala, Darussalam, Banda Aceh"
          disabled={submitting}
        />

        <BulkUploadZone
          id="new-pdf-upload"
          files={files}
          onFilesChange={setFiles}
          label="Lampiran Bukti PDF (Opsional untuk Simulasi, Wajib untuk Menunggu Verifikasi)"
          helperText="Lampirkan satu atau beberapa file PDF (maks. 1 MB per file) agar status langsung menjadi Menunggu Verifikasi (50% SKK)."
          disabled={submitting}
        />

        <div className="actions-row">
          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting}
          >
            {submitting
              ? "Menyimpan..."
              : files.length > 0
                ? "Simpan & Unggah Bukti PDF"
                : "Simpan sebagai Simulasi"}
          </button>
          <Link href="/activities/bulk" className="btn btn-secondary">
            Bulk Upload ke Draft
          </Link>
        </div>
      </form>
    </section>
  );
}
