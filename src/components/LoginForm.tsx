"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import {
  mapAuthApiError,
  notifyAuthChanged,
  validateLoginFormClient,
} from "@/lib/auth-forms";

interface LoginFormProps {
  adminContactInfo: string;
}

export function LoginForm({ adminContactInfo }: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const validation = validateLoginFormClient({ email, password });
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          email: email.trim(),
          password,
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

      notifyAuthChanged();
      router.push("/settings");
      router.refresh();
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
          <span className="eyebrow">Akses Akun</span>
          <h1>Masuk ke Skapi</h1>
          <p className="muted">
            Gunakan email dan password akun Skapi yang sudah terdaftar.
          </p>
        </div>

        {error && (
          <div role="alert" className="alert-error">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="stack-md" noValidate>
          <div className="field-group">
            <label htmlFor="login-email" className="field-label">
              Email
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              className="input"
              placeholder="nama@gmail.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="login-password" className="field-label">
              Password
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              className="input"
              placeholder="Masukkan password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </div>

          <div className="actions-row">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? "Memproses..." : "Masuk"}
            </button>
            <Link href="/register" className="btn btn-secondary">
              Belum punya akun? Daftar
            </Link>
          </div>
        </form>
      </section>

      <aside className="info-box stack-sm" aria-label="Bantuan Lupa Password dan Sengketa NPM">
        <h2 className="info-box-title">Bantuan Lupa Password &amp; Sengketa NPM</h2>
        <p>{adminContactInfo}</p>
        <div>
          <Link href="/reset-password" className="btn btn-secondary">
            Punya kode reset? Atur Ulang Password
          </Link>
        </div>
      </aside>
    </div>
  );
}
