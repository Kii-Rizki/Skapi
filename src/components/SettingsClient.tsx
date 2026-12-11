"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  type ClientAuthUser,
  formatAnonymousPreview,
  mapAuthApiError,
  notifyAuthChanged,
} from "@/lib/auth-forms";

export function SettingsClient() {
  const router = useRouter();
  const [user, setUser] = useState<ClientAuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadProfile() {
      setLoading(true);
      setErrorMessage(null);
      try {
        const response = await fetch("/api/auth/me", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });

        if (response.status === 401) {
          setUnauthenticated(true);
          setUser(null);
          return;
        }

        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as {
            code?: string;
            error?: string;
          } | null;
          setErrorMessage(mapAuthApiError(response.status, body));
          return;
        }

        const data = (await response.json()) as { user?: ClientAuthUser };
        if (data.user) {
          setUser(data.user);
          setUnauthenticated(false);
        } else {
          setUnauthenticated(true);
        }
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") {
          return;
        }
        setErrorMessage("Gagal memuat profil. Periksa koneksi internet kamu.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadProfile();
    return () => controller.abort();
  }, []);

  async function handleTogglePrivacy(field: "isAnonymousName" | "hideNpm") {
    if (!user || savingPrivacy) {
      return;
    }

    setSavingPrivacy(true);
    setStatusMessage(null);
    setErrorMessage(null);

    const payload =
      field === "isAnonymousName"
        ? { isAnonymousName: !user.isAnonymousName }
        : { hideNpm: !user.hideNpm };

    try {
      const response = await fetch("/api/auth/privacy", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });

      const body = (await response.json().catch(() => null)) as {
        user?: ClientAuthUser;
        code?: string;
        error?: string;
      } | null;

      if (!response.ok || !body?.user) {
        setErrorMessage(mapAuthApiError(response.status, body));
        return;
      }

      setUser(body.user);
      notifyAuthChanged();
      setStatusMessage("Pengaturan privasi berhasil disimpan.");
    } catch {
      setErrorMessage("Gagal menyimpan pengaturan privasi.");
    } finally {
      setSavingPrivacy(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
    } finally {
      setUser(null);
      notifyAuthChanged();
      setLoggingOut(false);
      router.push("/login");
    }
  }

  if (loading) {
    return (
      <section className="card stack-sm">
        <h1>Pengaturan Akun</h1>
        <p className="muted">Memuat profil dan preferensi privasi...</p>
      </section>
    );
  }

  if (unauthenticated || !user) {
    return (
      <section className="card stack-md">
        <h1>Pengaturan Akun</h1>
        <p className="muted">
          Kamu belum masuk. Silakan masuk terlebih dahulu untuk melihat profil
          dan mengatur privasi Leaderboard.
        </p>
        {errorMessage && (
          <div role="alert" className="alert-error">
            {errorMessage}
          </div>
        )}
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

  const anonymousAlias = formatAnonymousPreview(user.id);

  return (
    <div className="stack-lg">
      <section className="card stack-md">
        <div className="stack-sm">
          <span className="eyebrow">Profil Mahasiswa</span>
          <h1>Pengaturan Akun &amp; Privasi</h1>
        </div>

        <dl className="profile-grid">
          <div className="profile-item">
            <dt className="profile-term">Nama</dt>
            <dd className="profile-value">{user.name}</dd>
          </div>
          <div className="profile-item">
            <dt className="profile-term">Email</dt>
            <dd className="profile-value">{user.email}</dd>
          </div>
          <div className="profile-item">
            <dt className="profile-term">NPM</dt>
            <dd className="profile-value">{user.npm}</dd>
          </div>
          <div className="profile-item">
            <dt className="profile-term">Program Studi</dt>
            <dd className="profile-value">{user.prodi}</dd>
          </div>
          <div className="profile-item">
            <dt className="profile-term">Angkatan</dt>
            <dd className="profile-value">{user.angkatan}</dd>
          </div>
          <div className="profile-item">
            <dt className="profile-term">Jenjang</dt>
            <dd className="profile-value">{user.jenjang}</dd>
          </div>
        </dl>
      </section>

      <section className="card stack-md" aria-labelledby="privacy-heading">
        <div className="stack-sm">
          <h2 id="privacy-heading">Pengaturan Privasi Leaderboard</h2>
          <p className="muted">
            Atur identitas yang terlihat oleh mahasiswa lain di Leaderboard
            publik.
          </p>
        </div>

        {statusMessage && (
          <div role="status" className="alert-success">
            {statusMessage}
          </div>
        )}

        {errorMessage && (
          <div role="alert" className="alert-error">
            {errorMessage}
          </div>
        )}

        <div className="stack-md">
          <div className="switch-row">
            <div className="stack-sm">
              <label htmlFor="switch-anonymous-name" className="field-label">
                Samarkan nama di Leaderboard
              </label>
              <p className="field-hint">
                Jika aktif, publik melihat{" "}
                <strong>{anonymousAlias}</strong> sementara Program Studi dan
                Angkatan tetap tampil. Admin verifikator tetap melihat nama
                aslimu.
              </p>
              <span className="preview-chip">
                Pratinjau publik:{" "}
                {user.isAnonymousName ? anonymousAlias : user.name}
              </span>
            </div>

            <button
              id="switch-anonymous-name"
              type="button"
              role="switch"
              aria-checked={user.isAnonymousName}
              aria-label="Samarkan nama di Leaderboard"
              className="switch-btn"
              disabled={savingPrivacy}
              onClick={() => void handleTogglePrivacy("isAnonymousName")}
            >
              <span className="switch-thumb" aria-hidden="true" />
            </button>
          </div>

          <div className="switch-row">
            <div className="stack-sm">
              <label htmlFor="switch-hide-npm" className="field-label">
                Sembunyikan NPM dari publik
              </label>
              <p className="field-hint">
                Secara bawaan NPM disembunyikan dari Leaderboard publik.
                Matikan hanya jika kamu ingin NPM terlihat oleh publik.
              </p>
              <span className="preview-chip">
                Pratinjau NPM publik:{" "}
                {user.hideNpm ? "Disembunyikan" : user.npm}
              </span>
            </div>

            <button
              id="switch-hide-npm"
              type="button"
              role="switch"
              aria-checked={user.hideNpm}
              aria-label="Sembunyikan NPM dari publik"
              className="switch-btn"
              disabled={savingPrivacy}
              onClick={() => void handleTogglePrivacy("hideNpm")}
            >
              <span className="switch-thumb" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      <section className="card actions-row">
        <button
          type="button"
          className="btn btn-danger-outline"
          onClick={handleLogout}
          disabled={loggingOut}
        >
          {loggingOut ? "Keluar..." : "Keluar dari Akun"}
        </button>
      </section>
    </div>
  );
}
