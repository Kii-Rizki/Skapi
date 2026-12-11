"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  type ClientActivity,
  buildOfficialAssistantData,
  getTrustStatusMeta,
  mapActivityApiError,
} from "@/lib/activity-forms";

type AssistantFilter = "ready" | "not_submitted" | "submitted" | "all";

const FILTER_TABS: ReadonlyArray<{ id: AssistantFilter; label: string }> = [
  { id: "ready", label: "Siap Setor" },
  { id: "not_submitted", label: "Belum Disetor" },
  { id: "submitted", label: "Sudah Disetor" },
  { id: "all", label: "Semua" },
];

async function copyTextWithFallback(text: string): Promise<boolean> {
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }

  if (typeof document === "undefined") {
    return false;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}

export function OfficialAssistantClient() {
  const [authState, setAuthState] = useState<
    "checking" | "authenticated" | "unauthenticated"
  >("checking");
  const [activities, setActivities] = useState<ClientActivity[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<AssistantFilter>("all");
  const [copiedCellKey, setCopiedCellKey] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadActivities() {
      setLoading(true);
      try {
        const authResponse = await fetch("/api/auth/me", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });

        if (!authResponse.ok) {
          if (!controller.signal.aborted) {
            setAuthState("unauthenticated");
          }
          return;
        }

        if (!controller.signal.aborted) {
          setAuthState("authenticated");
        }

        const response = await fetch("/api/activities", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });

        const body = (await response.json().catch(() => null)) as {
          activities?: ClientActivity[];
          error?: string;
        } | null;

        if (!response.ok) {
          if (!controller.signal.aborted) {
            setErrorMessage(mapActivityApiError(response.status, body));
          }
          return;
        }

        if (!controller.signal.aborted) {
          setActivities(body?.activities ?? []);
        }
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") {
          return;
        }
        if (!controller.signal.aborted) {
          setErrorMessage("Gagal memuat daftar kegiatan.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadActivities();
    return () => controller.abort();
  }, []);

  const draftCount = useMemo(
    () => activities.filter((item) => item.trustStatus === "draft").length,
    [activities],
  );

  const nonDraftActivities = useMemo(
    () => activities.filter((item) => item.trustStatus !== "draft"),
    [activities],
  );

  const filteredActivities = useMemo(() => {
    switch (filter) {
      case "ready":
        return nonDraftActivities.filter(
          (item) =>
            !item.sudahInputResmi &&
            item.proofs.length > 0 &&
            item.trustStatus !== "rejected",
        );
      case "not_submitted":
        return nonDraftActivities.filter((item) => !item.sudahInputResmi);
      case "submitted":
        return nonDraftActivities.filter((item) => item.sudahInputResmi);
      case "all":
        return nonDraftActivities;
    }
  }, [filter, nonDraftActivities]);

  async function handleCopyColumn(
    activityId: string,
    columnId: string,
    columnLabel: string,
    value: string,
  ) {
    setErrorMessage(null);
    const copied = await copyTextWithFallback(value);
    if (!copied) {
      setErrorMessage(
        `Gagal menyalin kolom "${columnLabel}". Salin manual dari teks di layar.`,
      );
      return;
    }
    setCopiedCellKey(`${activityId}:${columnId}`);
    setStatusMessage(`Kolom "${columnLabel}" berhasil disalin.`);
  }

  async function handleToggleOfficialSubmitted(
    activity: ClientActivity,
    nextChecked: boolean,
  ) {
    const previousChecked = activity.sudahInputResmi;
    setErrorMessage(null);
    setStatusMessage(null);
    setTogglingId(activity.id);
    setActivities((prev) =>
      prev.map((item) =>
        item.id === activity.id
          ? { ...item, sudahInputResmi: nextChecked }
          : item,
      ),
    );

    try {
      const response = await fetch(`/api/activities/${activity.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ sudahInputResmi: nextChecked }),
      });

      const body = (await response.json().catch(() => null)) as {
        activity?: ClientActivity;
        error?: string;
      } | null;

      if (!response.ok || !body?.activity) {
        setActivities((prev) =>
          prev.map((item) =>
            item.id === activity.id
              ? { ...item, sudahInputResmi: previousChecked }
              : item,
          ),
        );
        setErrorMessage(mapActivityApiError(response.status, body));
        return;
      }

      const updated = body.activity;
      setActivities((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setStatusMessage(
        updated.sudahInputResmi
          ? `"${updated.namaKegiatan}" ditandai sudah disetor ke krs.usk.ac.id/skpi.`
          : `"${updated.namaKegiatan}" ditandai belum disetor.`,
      );
    } catch {
      setActivities((prev) =>
        prev.map((item) =>
          item.id === activity.id
            ? { ...item, sudahInputResmi: previousChecked }
            : item,
        ),
      );
      setErrorMessage("Gagal memperbarui status setor ke web resmi.");
    } finally {
      setTogglingId(null);
    }
  }

  if (authState === "checking" || loading) {
    return (
      <section className="card stack-sm">
        <p className="muted">Memuat data kegiatan untuk asisten pengisian...</p>
      </section>
    );
  }

  if (authState === "unauthenticated") {
    return (
      <section className="card stack-md">
        <h2>Masuk Diperlukan</h2>
        <p className="muted">
          Silakan masuk terlebih dahulu untuk melihat daftar kegiatan siap salin
          ke portal resmi SKPI USK.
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
        <div className="filter-tabs" role="group" aria-label="Filter kegiatan asisten">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className="pill-btn"
              aria-pressed={filter === tab.id}
              onClick={() => setFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {draftCount > 0 && (
          <div className="info-box actions-row">
            <span className="field-hint">
              Masih ada {draftCount} draft yang belum dilengkapi.
            </span>
            <Link href="/activities/bulk" className="btn btn-soft">
              Lengkapi Draft
            </Link>
          </div>
        )}

        {errorMessage && (
          <div role="alert" className="alert-error">
            {errorMessage}
          </div>
        )}

        {statusMessage && (
          <div role="status" className="alert-success">
            {statusMessage}
          </div>
        )}
      </section>

      {filteredActivities.length === 0 ? (
        <section className="card stack-md">
          <p className="muted">
            Tidak ada kegiatan pada filter ini. Catat kegiatan baru atau
            lengkapi draft terlebih dahulu.
          </p>
          <div className="actions-row">
            <Link href="/activities/new" className="btn btn-primary">
              Catat Kegiatan
            </Link>
            <Link href="/activities/bulk" className="btn btn-secondary">
              Bulk Upload Draft
            </Link>
          </div>
        </section>
      ) : (
        <div className="stack-lg">
          {filteredActivities.map((activity) => {
            const assistant = buildOfficialAssistantData(activity);
            const statusMeta = getTrustStatusMeta(activity.trustStatus);

            return (
              <article
                key={activity.id}
                className="assistant-card stack-md"
                data-activity-id={activity.id}
              >
                <div className="card-header-row">
                  <div className="card-title-wrap">
                    <div className="actions-row">
                      <span className={statusMeta.badgeClass}>
                        {statusMeta.label}
                      </span>
                      <span className="selected-badge">
                        {activity.bobot} SKK
                      </span>
                      <span className="field-hint">
                        {activity.academicTerm} · Semester{" "}
                        {activity.semesterIndex}
                      </span>
                    </div>
                    <h2>{activity.namaKegiatan}</h2>
                  </div>
                </div>

                <div className="assistant-columns">
                  {assistant.columns.map((col) => {
                    const isCopied =
                      copiedCellKey === `${activity.id}:${col.id}`;
                    return (
                      <div key={col.id} className="assistant-row">
                        <div className="assistant-row-content">
                          <span className="assistant-row-label">
                            {col.label}
                          </span>
                          <span className="assistant-value">{col.value}</span>
                          {col.note && (
                            <span className="field-hint">{col.note}</span>
                          )}
                        </div>

                        {col.copyable && (
                          <button
                            type="button"
                            className={`btn ${isCopied ? "btn-soft" : "btn-secondary"}`}
                            data-copy-col={col.id}
                            aria-label={`Salin ${col.label}`}
                            onClick={() =>
                              void handleCopyColumn(
                                activity.id,
                                col.id,
                                col.label,
                                col.value,
                              )
                            }
                          >
                            {isCopied ? "Tersalin" : "Salin"}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="signer-box stack-sm">
                  <p className="info-box-title">
                    Syarat Penandatangan (Tabel 2.1 Panduan SKPI)
                  </p>
                  {assistant.signer ? (
                    <>
                      <p className="field-hint">
                        <strong>Tingkat {assistant.signer.tingkatLabel}:</strong>{" "}
                        {assistant.signer.penandatangan}
                      </p>
                      <p className="field-hint">{assistant.signer.kriteria}</p>
                    </>
                  ) : (
                    <p className="field-hint">{assistant.signerFallbackNote}</p>
                  )}
                </div>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    className="checkbox-input"
                    checked={activity.sudahInputResmi}
                    disabled={togglingId === activity.id}
                    onChange={(event) =>
                      void handleToggleOfficialSubmitted(
                        activity,
                        event.target.checked,
                      )
                    }
                  />
                  <span>Sudah disetor ke krs.usk.ac.id/skpi</span>
                </label>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
