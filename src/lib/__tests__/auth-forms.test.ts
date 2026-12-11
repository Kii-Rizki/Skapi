import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AUTH_CHANGED_EVENT,
  DEFAULT_ADMIN_CONTACT_INFO,
  filterProdiOptions,
  formatAnonymousPreview,
  mapAuthApiError,
  notifyAuthChanged,
  validateLoginFormClient,
  validateRegisterFormClient,
  validateResetPasswordFormClient,
} from "@/lib/auth-forms";

describe("auth-forms helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("filterProdiOptions", () => {
    it("finds Informatika by name", () => {
      const results = filterProdiOptions("informatika");
      expect(results.some((item) => item.code === "fmipa-s1-informatika")).toBe(true);
      expect(results.every((item) => item.name.toLowerCase().includes("informatika"))).toBe(
        true,
      );
    });

    it("filters Akuntansi by D3, S1, and ALL", () => {
      const d3Only = filterProdiOptions("akuntansi", "D3");
      const s1Only = filterProdiOptions("akuntansi", "S1");
      const allJenjang = filterProdiOptions("akuntansi", "ALL");

      expect(d3Only.length).toBeGreaterThan(0);
      expect(d3Only.every((item) => item.jenjang === "D3")).toBe(true);

      expect(s1Only.length).toBeGreaterThan(0);
      expect(s1Only.every((item) => item.jenjang === "S1")).toBe(true);

      expect(allJenjang.length).toBe(d3Only.length + s1Only.length);
    });

    it("matches prodi by faculty code FMIPA", () => {
      const fmipa = filterProdiOptions("FMIPA");
      expect(fmipa.length).toBeGreaterThan(0);
      expect(fmipa.every((item) => item.facultyCode === "FMIPA")).toBe(true);
      expect(fmipa.some((item) => item.code === "fmipa-s1-informatika")).toBe(true);
    });
  });

  describe("formatAnonymousPreview", () => {
    it("formats first 4 hex chars uppercase matching server format", () => {
      expect(formatAnonymousPreview("a9b2c3d4-1111-2222-3333-444455556666")).toBe(
        "Mahasiswa #A9B2",
      );
    });

    it("pads short or empty hex prefixes with zeroes", () => {
      expect(formatAnonymousPreview("ab")).toBe("Mahasiswa #AB00");
      expect(formatAnonymousPreview("---")).toBe("Mahasiswa #0000");
    });
  });

  describe("validateRegisterFormClient", () => {
    const validBase = {
      name: "Cut Nyak Dhien",
      email: "cut.dhien@gmail.com",
      password: "Password123",
      npm: "2208107010001",
      prodiCode: "fmipa-s1-informatika",
      angkatan: 2022,
    };

    it("accepts valid registration input", () => {
      expect(validateRegisterFormClient(validBase)).toEqual({ ok: true });
      expect(
        validateRegisterFormClient({ ...validBase, angkatan: "2023" }),
      ).toEqual({ ok: true });
    });

    it("rejects blank name, bad email, short password, invalid NPM, unknown prodi, and bad angkatan", () => {
      expect(
        validateRegisterFormClient({ ...validBase, name: "   " }).ok,
      ).toBe(false);
      expect(
        validateRegisterFormClient({ ...validBase, email: "bukan-email" }).ok,
      ).toBe(false);
      expect(
        validateRegisterFormClient({ ...validBase, password: "123" }).ok,
      ).toBe(false);
      expect(
        validateRegisterFormClient({ ...validBase, npm: "12345" }).ok,
      ).toBe(false);
      expect(
        validateRegisterFormClient({ ...validBase, npm: "220810701000a" }).ok,
      ).toBe(false);
      expect(
        validateRegisterFormClient({ ...validBase, prodiCode: "tidak-ada" }).ok,
      ).toBe(false);
      expect(
        validateRegisterFormClient({ ...validBase, angkatan: 2010 }).ok,
      ).toBe(false);
      expect(
        validateRegisterFormClient({ ...validBase, angkatan: "2023.5" }).ok,
      ).toBe(false);
    });
  });

  describe("validateLoginFormClient", () => {
    it("accepts valid credentials and rejects missing/invalid fields", () => {
      expect(
        validateLoginFormClient({
          email: "mahasiswa@gmail.com",
          password: "Password123",
        }),
      ).toEqual({ ok: true });

      expect(
        validateLoginFormClient({ email: "", password: "Password123" }).ok,
      ).toBe(false);
      expect(
        validateLoginFormClient({ email: "salah", password: "Password123" }).ok,
      ).toBe(false);
      expect(
        validateLoginFormClient({ email: "mahasiswa@gmail.com", password: "" }).ok,
      ).toBe(false);
    });
  });

  describe("validateResetPasswordFormClient", () => {
    it("accepts matching passwords and rejects invalid token or mismatch", () => {
      expect(
        validateResetPasswordFormClient({
          token: "kode-reset-abc",
          newPassword: "PasswordBaru123",
          confirmPassword: "PasswordBaru123",
        }),
      ).toEqual({ ok: true });

      expect(
        validateResetPasswordFormClient({
          token: "   ",
          newPassword: "PasswordBaru123",
          confirmPassword: "PasswordBaru123",
        }).ok,
      ).toBe(false);

      expect(
        validateResetPasswordFormClient({
          token: "kode-reset-abc",
          newPassword: "pendek",
          confirmPassword: "pendek",
        }).ok,
      ).toBe(false);

      const mismatch = validateResetPasswordFormClient({
        token: "kode-reset-abc",
        newPassword: "PasswordBaru123",
        confirmPassword: "PasswordLain123",
      });
      expect(mismatch.ok).toBe(false);
      if (!mismatch.ok) {
        expect(mismatch.error).toContain("tidak cocok");
      }
    });
  });

  describe("mapAuthApiError", () => {
    it("maps NPM_EXISTS, EMAIL_EXISTS, 401, invalid reset token, and fallback errors", () => {
      expect(
        mapAuthApiError(409, { code: "NPM_EXISTS", error: "NPM is already registered" }),
      ).toBe(
        "NPM ini sudah terdaftar pada akun lain. Jika itu NPM milikmu, hubungi admin lewat info kontak di halaman Masuk.",
      );

      expect(
        mapAuthApiError(409, { code: "EMAIL_EXISTS", error: "Email is already registered" }),
      ).toBe(
        "Email ini sudah terdaftar. Silakan masuk atau gunakan email lain.",
      );

      expect(mapAuthApiError(401, { error: "Invalid email or password" })).toBe(
        "Email atau password salah.",
      );

      expect(
        mapAuthApiError(400, { error: "Invalid or expired reset token" }),
      ).toBe(
        "Kode reset tidak valid, sudah digunakan, atau kedaluwarsa. Minta kode baru ke admin.",
      );

      expect(mapAuthApiError(400, { error: "Pesan khusus server" })).toBe(
        "Pesan khusus server",
      );

      expect(mapAuthApiError(500, null)).toContain("gangguan pada server");
      expect(DEFAULT_ADMIN_CONTACT_INFO.length).toBeGreaterThan(10);
    });
  });

  describe("notifyAuthChanged", () => {
    it("dispatches AUTH_CHANGED_EVENT on window when available", () => {
      const dispatchEvent = vi.fn();
      vi.stubGlobal("window", { dispatchEvent });
      notifyAuthChanged();
      expect(dispatchEvent).toHaveBeenCalledTimes(1);
      const emittedEvent = dispatchEvent.mock.calls[0]?.[0] as Event;
      expect(emittedEvent.type).toBe(AUTH_CHANGED_EVENT);
    });
  });
});
