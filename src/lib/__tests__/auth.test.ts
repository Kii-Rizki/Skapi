import { describe, expect, it } from "vitest";
import type { AppDatabase } from "@/db";
import { GET as getMe } from "@/app/api/auth/me/route";
import {
  PBKDF2_ITERATIONS,
  SESSION_COOKIE_NAME,
  extractSessionTokenFromCookieHeader,
  hashPassword,
  hashSessionToken,
  registerUser,
  resolveUserRole,
  validateAngkatan,
  validateEmail,
  validateJenjang,
  validateNpm,
  verifyPassword,
} from "@/lib/auth";

interface FakeUserRecord {
  email: string;
  npm: string;
}

function createFakeAuthDb(initialUsers: FakeUserRecord[] = []): AppDatabase {
  const storedUsers = [...initialUsers];
  const storedSessions: unknown[] = [];

  const db = {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => [...storedUsers],
        }),
      }),
    }),
    insert: () => ({
      values: async (row: unknown) => {
        if (
          typeof row === "object" &&
          row !== null &&
          "email" in row &&
          "npm" in row
        ) {
          const user = row as FakeUserRecord;
          if (storedUsers.some((existing) => existing.email === user.email)) {
            throw new Error("UNIQUE constraint failed: users.email");
          }
          if (storedUsers.some((existing) => existing.npm === user.npm)) {
            throw new Error("UNIQUE constraint failed: users.npm");
          }
          storedUsers.push({ email: user.email, npm: user.npm });
          return;
        }
        storedSessions.push(row);
      },
    }),
  };

  return db as unknown as AppDatabase;
}

describe("auth validation & role mapping", () => {
  it("accepts free and campus emails and rejects malformed emails", () => {
    expect(validateEmail("Student.Name@gmail.com")).toEqual({
      ok: true,
      data: "student.name@gmail.com",
    });
    expect(validateEmail("user@yahoo.com")).toEqual({
      ok: true,
      data: "user@yahoo.com",
    });
    expect(validateEmail("2308107010001@usk.ac.id")).toEqual({
      ok: true,
      data: "2308107010001@usk.ac.id",
    });

    expect(validateEmail("").ok).toBe(false);
    expect(validateEmail("not-an-email").ok).toBe(false);
    expect(validateEmail("user@localhost").ok).toBe(false);
    expect(validateEmail("user name@gmail.com").ok).toBe(false);
  });

  it("validates 12-15 digit NPM and rejects empty, letters, or wrong lengths", () => {
    expect(validateNpm(" 2308107010001 ")).toEqual({
      ok: true,
      data: "2308107010001",
    });
    expect(validateNpm("123456789012")).toEqual({
      ok: true,
      data: "123456789012",
    });

    expect(validateNpm("").ok).toBe(false);
    expect(validateNpm("230810701000A").ok).toBe(false);
    expect(validateNpm("12345678901").ok).toBe(false);
    expect(validateNpm("1234567890123456").ok).toBe(false);
  });

  it("validates jenjang S1/D3 and angkatan range", () => {
    expect(validateJenjang("S1")).toEqual({ ok: true, data: "S1" });
    expect(validateJenjang("D3")).toEqual({ ok: true, data: "D3" });
    expect(validateJenjang("S2").ok).toBe(false);

    expect(validateAngkatan(2023)).toEqual({ ok: true, data: 2023 });
    expect(validateAngkatan(2014).ok).toBe(false);
    expect(validateAngkatan(2036).ok).toBe(false);
  });

  it("maps ADMIN_EMAILS entries to admin and others to student", () => {
    const adminList = "lead@gmail.com, Reviewer@usk.ac.id , ";

    expect(resolveUserRole("lead@gmail.com", adminList)).toBe("admin");
    expect(resolveUserRole("reviewer@usk.ac.id", adminList)).toBe("admin");
    expect(resolveUserRole("student@gmail.com", adminList)).toBe("student");
    expect(resolveUserRole("lead@gmail.com", undefined)).toBe("student");
  });
});

describe("password hashing & session tokens", () => {
  it("hashes and verifies passwords using 100000 PBKDF2 iterations", async () => {
    const hashed = await hashPassword("rahasia-skpi-123");
    const parts = hashed.split("$");

    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe("pbkdf2_sha256");
    expect(Number(parts[1])).toBe(PBKDF2_ITERATIONS);
    expect(PBKDF2_ITERATIONS).toBe(100_000);

    await expect(verifyPassword("rahasia-skpi-123", hashed)).resolves.toBe(
      true
    );
    await expect(verifyPassword("wrong-password", hashed)).resolves.toBe(false);
  });

  it("extracts session token from cookie header and hashes deterministically", async () => {
    const token = "abc_123-XYZ";
    const cookieHeader = `theme=dark; ${SESSION_COOKIE_NAME}=${token}; path=/`;

    expect(extractSessionTokenFromCookieHeader(cookieHeader)).toBe(token);
    expect(extractSessionTokenFromCookieHeader("theme=dark")).toBeNull();
    expect(extractSessionTokenFromCookieHeader(null)).toBeNull();

    const hashA = await hashSessionToken(token);
    const hashB = await hashSessionToken(token);
    expect(hashA).toBe(hashB);
    expect(hashA).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("registerUser & /api/auth/me", () => {
  it("returns NPM_EXISTS when NPM is already registered", async () => {
    const db = createFakeAuthDb([
      { email: "existing@gmail.com", npm: "2308107010001" },
    ]);

    const result = await registerUser(db, {
      email: "newuser@gmail.com",
      password: "password123",
      name: "Budi",
      npm: "2308107010001",
      prodi: "Informatika",
      angkatan: 2023,
      jenjang: "S1",
    });

    expect(result).toEqual({
      ok: false,
      code: "NPM_EXISTS",
      error: "NPM is already registered",
    });
  });

  it("returns EMAIL_EXISTS when email is already registered", async () => {
    const db = createFakeAuthDb([
      { email: "existing@gmail.com", npm: "2308107010001" },
    ]);

    const result = await registerUser(db, {
      email: "existing@gmail.com",
      password: "password123",
      name: "Budi",
      npm: "2308107010099",
      prodi: "Informatika",
      angkatan: 2023,
      jenjang: "S1",
    });

    expect(result).toEqual({
      ok: false,
      code: "EMAIL_EXISTS",
      error: "Email is already registered",
    });
  });

  it("registers a new user with role mapped from ADMIN_EMAILS", async () => {
    const db = createFakeAuthDb();

    const result = await registerUser(
      db,
      {
        email: "admin@gmail.com",
        password: "password123",
        name: "Admin Skapi",
        npm: "2308107010002",
        prodi: "Informatika",
        angkatan: 2022,
        jenjang: "S1",
      },
      "admin@gmail.com"
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.user.role).toBe("admin");
      expect(result.user.email).toBe("admin@gmail.com");
      expect(result.user.npm).toBe("2308107010002");
      expect("passwordHash" in result.user).toBe(false);
      expect(result.sessionToken.length).toBeGreaterThan(20);
    }
  });

  it("returns HTTP 401 from GET /api/auth/me when session cookie is missing", async () => {
    const request = new Request("http://localhost/api/auth/me", {
      method: "GET",
    });

    const response = await getMe(request);
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
  });
});
