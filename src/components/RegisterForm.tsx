"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useState } from "react";
import { getProdiByCode } from "@/domain/skpi/prodi";
import type { JenjangStudi } from "@/domain/skpi/types";
import {
  filterProdiOptions,
  mapAuthApiError,
  notifyAuthChanged,
  validateRegisterFormClient,
} from "@/lib/auth-forms";

type JenjangFilter = "ALL" | JenjangStudi;

export function RegisterForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [npm, setNpm] = useState("");
  const [prodiQuery, setProdiQuery] = useState("");
  const [jenjangFilter, setJenjangFilter] = useState<JenjangFilter>("ALL");
  const [prodiCode, setProdiCode] = useState("");
  const [angkatan, setAngkatan] = useState("2023");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const filteredProdi = useMemo(
    () => filterProdiOptions(prodiQuery, jenjangFilter),
    [prodiQuery, jenjangFilter],
  );

  const selectedProdi = useMemo(
    () => (prodiCode ? getProdiByCode(prodiCode) : undefined),
    [prodiCode],
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const validation = validateRegisterFormClient({
      name,
      email,
      password,
      npm,
      prodiCode,
      angkatan,
    });
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    const prodi = getProdiByCode(prodiCode);
    if (!prodi) {
      setError("Pilih Program Studi USK dari daftar.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          npm: npm.trim(),
          prodiCode: prodi.code,
          angkatan: Number(angkatan),
          jenjang: prodi.jenjang,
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
          <span className="eyebrow">Pendaftaran Mahasiswa USK</span>
          <h1>Daftar Akun Skapi</h1>
          <p className="muted">
            Buat akun pelacak SKK &amp; SKPI. Gunakan email pribadi aktif dan
            NPM USK milikmu.
          </p>
        </div>

        {error && (
          <div role="alert" className="alert-error">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="stack-md" noValidate>
          <div className="field-group">
            <label htmlFor="reg-name" className="field-label">
              Nama Lengkap
            </label>
            <input
              id="reg-name"
              name="name"
              type="text"
              autoComplete="name"
              className="input"
              placeholder="Contoh: Cut Nyak Dhien"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="reg-email" className="field-label">
              Email Bebas
            </label>
            <input
              id="reg-email"
              name="email"
              type="email"
              autoComplete="email"
              className="input"
              placeholder="nama@gmail.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <span className="field-hint">
              Boleh Gmail/email pribadi, tidak wajib email kampus.
            </span>
          </div>

          <div className="field-group">
            <label htmlFor="reg-password" className="field-label">
              Password
            </label>
            <input
              id="reg-password"
              name="password"
              type="password"
              autoComplete="new-password"
              className="input"
              placeholder="Minimal 8 karakter"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="reg-npm" className="field-label">
              NPM Wajib Unik
            </label>
            <input
              id="reg-npm"
              name="npm"
              type="text"
              inputMode="numeric"
              className="input"
              placeholder="Contoh: 2308107010001 (12–15 digit)"
              value={npm}
              onChange={(event) => setNpm(event.target.value)}
              required
            />
            <span className="field-hint">
              NPM disembunyikan dari publik secara bawaan.
            </span>
          </div>

          <div className="field-group">
            <label htmlFor="prodi-search" className="field-label">
              Program Studi USK
            </label>
            <input
              id="prodi-search"
              type="search"
              aria-label="Cari Program Studi atau Fakultas"
              className="input"
              placeholder="Cari nama prodi atau fakultas, mis. Informatika"
              value={prodiQuery}
              onChange={(event) => setProdiQuery(event.target.value)}
            />

            <div className="pill-row" role="group" aria-label="Filter Jenjang Prodi">
              {(["ALL", "S1", "D3"] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  className="pill-btn"
                  aria-pressed={jenjangFilter === level}
                  onClick={() => setJenjangFilter(level)}
                >
                  {level === "ALL" ? "Semua" : level}
                </button>
              ))}
            </div>

            <div
              role="listbox"
              aria-label="Daftar Program Studi USK"
              className="prodi-listbox"
            >
              {filteredProdi.length === 0 ? (
                <p className="muted">
                  Tidak ada program studi yang cocok dengan pencarianmu.
                </p>
              ) : (
                filteredProdi.map((option) => {
                  const isSelected = prodiCode === option.code;
                  return (
                    <button
                      key={option.code}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-prodi-code={option.code}
                      className="prodi-option"
                      onClick={() => setProdiCode(option.code)}
                    >
                      {option.name} ({option.jenjang}) — {option.facultyName}
                    </button>
                  );
                })
              )}
            </div>

            {selectedProdi && (
              <div className="selected-badge" aria-live="polite">
                <span>
                  Terpilih: {selectedProdi.name} ({selectedProdi.jenjang}) —{" "}
                  {selectedProdi.facultyName}
                </span>
              </div>
            )}
          </div>

          <div className="two-col-grid">
            <div className="field-group">
              <label htmlFor="reg-angkatan" className="field-label">
                Angkatan
              </label>
              <input
                id="reg-angkatan"
                name="angkatan"
                type="number"
                min={2015}
                max={2035}
                className="input"
                value={angkatan}
                onChange={(event) => setAngkatan(event.target.value)}
                required
              />
            </div>

            <div className="field-group">
              <label htmlFor="reg-jenjang" className="field-label">
                Jenjang (Otomatis)
              </label>
              <input
                id="reg-jenjang"
                type="text"
                readOnly
                className="input input-readonly"
                value={
                  selectedProdi
                    ? `${selectedProdi.jenjang} (Target ${selectedProdi.jenjang === "S1" ? "1.000" : "750"} SKK)`
                    : "Pilih Prodi dulu"
                }
              />
            </div>
          </div>

          <div className="actions-row">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? "Mendaftarkan..." : "Daftar"}
            </button>
            <Link href="/login" className="btn btn-secondary">
              Sudah punya akun? Masuk
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}
