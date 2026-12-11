import { getProdiByCode, searchProdi, type UskProdiOption } from "@/domain/skpi/prodi";
import type { JenjangStudi } from "@/domain/skpi/types";

export const AUTH_CHANGED_EVENT = "skapi-auth-changed";

export const DEFAULT_ADMIN_CONTACT_INFO =
  "Hubungi admin resmi Skapi (pengelola kampus) untuk bantuan kode reset password atau penyelesaian sengketa NPM.";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NPM_PATTERN = /^\d{12,15}$/;
const MIN_ANGKATAN = 2015;
const MAX_ANGKATAN = 2035;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

export interface ClientAuthUser {
  id: string;
  email: string;
  name: string;
  npm: string;
  prodi: string;
  prodiCode: string;
  angkatan: number;
  jenjang: JenjangStudi;
  role: "student" | "admin";
  isAnonymousName: boolean;
  hideNpm: boolean;
  rejectionCount: number;
  pendingBlocked: boolean;
}

export type ClientValidationResult =
  | { ok: true }
  | { ok: false; error: string };

/**
 * Broadcast an auth or privacy state change to client listeners (e.g. Navbar).
 */
export function notifyAuthChanged(): void {
  if (typeof window === "undefined") {
    return;
  }
  const event =
    typeof CustomEvent === "function"
      ? new CustomEvent(AUTH_CHANGED_EVENT)
      : new Event(AUTH_CHANGED_EVENT);
  window.dispatchEvent(event);
}

/**
 * Filter official USK study programs by text query and optional jenjang filter.
 */
export function filterProdiOptions(
  query: string,
  jenjang?: JenjangStudi | "ALL",
): UskProdiOption[] {
  const resolvedJenjang = jenjang === "ALL" ? undefined : jenjang;
  return [...searchProdi(query, resolvedJenjang)];
}

/**
 * Format the public anonymous alias matching the server's `Mahasiswa #XXXX` format.
 */
export function formatAnonymousPreview(userId: string): string {
  const hexOnly = userId.replace(/-/g, "").replace(/[^0-9a-fA-F]/g, "");
  const suffix = (hexOnly.slice(0, 4) || "0000").toUpperCase().padEnd(4, "0");
  return `Mahasiswa #${suffix}`;
}

function validateEmailClient(raw: string): ClientValidationResult {
  const normalized = raw.trim().toLowerCase();
  if (normalized.length === 0) {
    return { ok: false, error: "Email wajib diisi." };
  }
  if (normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) {
    return { ok: false, error: "Format email tidak valid." };
  }
  return { ok: true };
}

function validatePasswordClient(raw: string): ClientValidationResult {
  if (raw.length < MIN_PASSWORD_LENGTH || raw.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Password harus terdiri dari ${MIN_PASSWORD_LENGTH} hingga ${MAX_PASSWORD_LENGTH} karakter.`,
    };
  }
  return { ok: true };
}

/**
 * Validate registration form fields on the client before submitting to `/api/auth/register`.
 */
export function validateRegisterFormClient(input: {
  name: string;
  email: string;
  password: string;
  npm: string;
  prodiCode: string;
  angkatan: number | string;
}): ClientValidationResult {
  const trimmedName = input.name.trim();
  if (trimmedName.length === 0) {
    return { ok: false, error: "Nama lengkap wajib diisi." };
  }
  if (trimmedName.length > 120) {
    return { ok: false, error: "Nama lengkap maksimal 120 karakter." };
  }

  const emailCheck = validateEmailClient(input.email);
  if (!emailCheck.ok) {
    return emailCheck;
  }

  const passwordCheck = validatePasswordClient(input.password);
  if (!passwordCheck.ok) {
    return passwordCheck;
  }

  const trimmedNpm = input.npm.trim();
  if (!NPM_PATTERN.test(trimmedNpm)) {
    return { ok: false, error: "NPM harus terdiri dari 12 hingga 15 digit angka." };
  }

  const prodi = getProdiByCode(input.prodiCode);
  if (!prodi) {
    return { ok: false, error: "Pilih Program Studi USK dari daftar." };
  }

  const parsedAngkatan =
    typeof input.angkatan === "number"
      ? input.angkatan
      : /^\d+$/.test(input.angkatan.trim())
        ? Number(input.angkatan.trim())
        : Number.NaN;

  if (
    !Number.isInteger(parsedAngkatan) ||
    parsedAngkatan < MIN_ANGKATAN ||
    parsedAngkatan > MAX_ANGKATAN
  ) {
    return {
      ok: false,
      error: `Angkatan harus berupa tahun antara ${MIN_ANGKATAN} hingga ${MAX_ANGKATAN}.`,
    };
  }

  return { ok: true };
}

/**
 * Validate login form fields on the client before submitting to `/api/auth/login`.
 */
export function validateLoginFormClient(input: {
  email: string;
  password: string;
}): ClientValidationResult {
  const emailCheck = validateEmailClient(input.email);
  if (!emailCheck.ok) {
    return emailCheck;
  }

  if (input.password.length === 0) {
    return { ok: false, error: "Password wajib diisi." };
  }

  return { ok: true };
}

/**
 * Validate password reset form fields including password confirmation match.
 */
export function validateResetPasswordFormClient(input: {
  token: string;
  newPassword: string;
  confirmPassword: string;
}): ClientValidationResult {
  const trimmedToken = input.token.trim();
  if (trimmedToken.length === 0) {
    return { ok: false, error: "Kode reset dari admin wajib diisi." };
  }
  if (trimmedToken.length > 512) {
    return { ok: false, error: "Kode reset terlalu panjang." };
  }

  const passwordCheck = validatePasswordClient(input.newPassword);
  if (!passwordCheck.ok) {
    return passwordCheck;
  }

  if (input.newPassword !== input.confirmPassword) {
    return {
      ok: false,
      error: "Konfirmasi password tidak cocok dengan password baru.",
    };
  }

  return { ok: true };
}

/**
 * Map auth API status codes and error codes into clear Indonesian user messages.
 */
export function mapAuthApiError(
  status: number,
  body: { code?: string; error?: string } | null,
): string {
  if (body?.code === "NPM_EXISTS") {
    return "NPM ini sudah terdaftar pada akun lain. Jika itu NPM milikmu, hubungi admin lewat info kontak di halaman Masuk.";
  }

  if (body?.code === "EMAIL_EXISTS") {
    return "Email ini sudah terdaftar. Silakan masuk atau gunakan email lain.";
  }

  if (status === 401) {
    return "Email atau password salah.";
  }

  const rawError = body?.error?.trim() ?? "";
  const lower = rawError.toLowerCase();

  if (
    lower.includes("reset token") ||
    lower.includes("invalid or expired") ||
    lower.includes("expired reset")
  ) {
    return "Kode reset tidak valid, sudah digunakan, atau kedaluwarsa. Minta kode baru ke admin.";
  }

  if (lower === "invalid json body") {
    return "Format permintaan tidak valid.";
  }

  if (rawError.length > 0) {
    return rawError;
  }

  if (status >= 500) {
    return "Terjadi gangguan pada server. Silakan coba beberapa saat lagi.";
  }

  return "Permintaan tidak dapat diproses. Periksa kembali data yang kamu masukkan.";
}
