"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
import {
  mapAuthApiError,
  validateResetPasswordFormClient,
} from "@/lib/auth-forms";

export function ResetPasswordForm() {
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const queryToken = params.get("token");
    if (queryToken && queryToken.trim().length > 0) {
      setToken(queryToken.trim());
    }
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    const validation = validateResetPasswordFormClient({
      token,
      newPassword,
      confirmPassword,
    });
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          token: token.trim(),
          newPassword,
        }),
      });

      const body = (await response.json().catch(() => null)) as {
        code?: string;
        error?: string;
      } | null;

      if (!response.ok) {
        setError(mapAuthApiError(response.status, body));
        return;
      }

      setSuccess(
        "Password berhasil diperbarui. Silakan masuk menggunakan password baru kamu.",
      );
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      setError("Gagal terhubung ke server. Periksa koneksi internet kamu.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-shell stack-lg">
      <section className="card stack-md">
        <div className="stack-sm">
          <span className="eyebrow">Pemulihan Akun</span>
          <h1>Atur Ulang Password</h1>
          <p className="muted">
            Masukkan kode reset sekali pakai yang diberikan admin Skapi beserta
            password barumu.
          </p>
        </div>

        {error && (
          <div role="alert" className="alert-error">
            {error}
          </div>
        )}

        {success && (
          <div role="status" className="alert-success stack-sm">
            <p>{success}</p>
            <div>
              <Link href="/login" className="btn btn-primary">
                Masuk ke Akun
              </Link>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="stack-md" noValidate>
          <div className="field-group">
            <label htmlFor="reset-token" className="field-label">
              Kode Reset Admin
            </label>
            <input
              id="reset-token"
              name="token"
              type="text"
              className="input"
              placeholder="Tempel kode reset dari admin"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="reset-password" className="field-label">
              Password Baru
            </label>
            <input
              id="reset-password"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              className="input"
              placeholder="Minimal 8 karakter"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="reset-confirm" className="field-label">
              Konfirmasi Password
            </label>
            <input
              id="reset-confirm"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              className="input"
              placeholder="Ulangi password baru"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
            />
          </div>

          <div className="actions-row">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? "Menyimpan..." : "Simpan Password Baru"}
            </button>
            <Link href="/login" className="btn btn-secondary">
              Kembali ke Masuk
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}
