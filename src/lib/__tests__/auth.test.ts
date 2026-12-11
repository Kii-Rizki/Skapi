import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import type { SQL } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { AppDatabase } from "@/db";
import { passwordResetTokens, sessions, users } from "@/db/schema";
import { GET as getMe } from "@/app/api/auth/me/route";
import { PATCH as patchPrivacy } from "@/app/api/auth/privacy/route";
import { POST as postResetPassword } from "@/app/api/auth/reset-password/route";
import {
  PBKDF2_ITERATIONS,
  SESSION_COOKIE_NAME,
  createPasswordResetToken,
  extractSessionTokenFromCookieHeader,
  formatAnonymousName,
  getAuthenticatedUser,
  hashPassword,
  hashSessionToken,
  registerUser,
  resetPasswordWithToken,
  resolveUserRole,
  updateUserPrivacy,
  validateAngkatan,
  validateEmail,
  validateJenjang,
  validateNpm,
  validatePrivacyInput,
  validateRegisterInput,
  validateResetPasswordInput,
  verifyPassword,
} from "@/lib/auth";

interface FakeUserRecord {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  npm: string;
  prodi: string;
  prodiCode: string;
  angkatan: number;
  jenjang: "S1" | "D3";
  role: "student" | "admin";
  isAnonymousName: boolean;
  hideNpm: boolean;
  rejectionCount: number;
  pendingBlocked: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface FakeSessionRecord {
  id: string;
  userId: string;
  expiresAt: Date;
  createdAt: Date;
}

interface FakeResetTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  createdByAdminId: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

const sqliteDialect = new SQLiteSyncDialect();

function toTimestampMs(value: unknown): number {
  if (value instanceof Date) {
    return value.getTime();
  }
  return Number(value);
}

function createFakeAuthDb(
  initialUsers: Partial<FakeUserRecord>[] = []
): AppDatabase & {
  _users: FakeUserRecord[];
  _sessions: FakeSessionRecord[];
  _resetTokens: FakeResetTokenRecord[];
} {
  const now = new Date();
  const storedUsers: FakeUserRecord[] = initialUsers.map((u, index) => ({
    id: u.id ?? `user-${index + 1}`,
    email: u.email ?? `user${index + 1}@example.com`,
    passwordHash: u.passwordHash ?? "placeholder",
    name: u.name ?? "User",
    npm: u.npm ?? `230810701000${index + 1}`,
    prodi: u.prodi ?? "Informatika",
    prodiCode: u.prodiCode ?? "fmipa-s1-informatika",
    angkatan: u.angkatan ?? 2023,
    jenjang: u.jenjang ?? "S1",
    role: u.role ?? "student",
    isAnonymousName: u.isAnonymousName ?? false,
    hideNpm: u.hideNpm ?? true,
    rejectionCount: u.rejectionCount ?? 0,
    pendingBlocked: u.pendingBlocked ?? false,
    createdAt: u.createdAt ?? now,
    updatedAt: u.updatedAt ?? now,
  }));
  const storedSessions: FakeSessionRecord[] = [];
  const storedResetTokens: FakeResetTokenRecord[] = [];

  function matchesWhere(
    table: unknown,
    row: Record<string, unknown>,
    whereExpr?: SQL
  ): boolean {
    if (!whereExpr) {
      return true;
    }
    const { sql, params } = sqliteDialect.sqlToQuery(whereExpr);
    if (table === users) {
      if (sql.includes('"users"."email"') && sql.includes('"users"."npm"')) {
        return row.email === params[0] || row.npm === params[1];
      }
      if (sql.includes('"users"."id"')) {
        return row.id === params[0];
      }
      if (sql.includes('"users"."email"')) {
        return row.email === params[0];
      }
    }
    if (table === sessions) {
      if (sql.includes('"sessions"."user_id"')) {
        return row.userId === params[0];
      }
      if (sql.includes('"sessions"."id"') && sql.includes('"sessions"."expires_at"')) {
        return (
          row.id === params[0] &&
          toTimestampMs(row.expiresAt) > toTimestampMs(params[1])
        );
      }
      if (sql.includes('"sessions"."id"')) {
        return row.id === params[0];
      }
    }
    if (table === passwordResetTokens) {
      if (
        sql.includes('"password_reset_tokens"."token_hash"') &&
        sql.includes('"password_reset_tokens"."used_at" is null') &&
        sql.includes('"password_reset_tokens"."expires_at"')
      ) {
        return (
          row.tokenHash === params[0] &&
          row.usedAt === null &&
          toTimestampMs(row.expiresAt) > toTimestampMs(params[1])
        );
      }
      if (
        sql.includes('"password_reset_tokens"."id"') &&
        sql.includes('"password_reset_tokens"."used_at" is null')
      ) {
        return row.id === params[0] && row.usedAt === null;
      }
    }
    return true;
  }

  function getStore(table: unknown): Record<string, unknown>[] {
    if (table === users) return storedUsers as unknown as Record<string, unknown>[];
    if (table === sessions) return storedSessions as unknown as Record<string, unknown>[];
    if (table === passwordResetTokens) {
      return storedResetTokens as unknown as Record<string, unknown>[];
    }
    throw new Error("Unsupported fake DB table");
  }

  const db = {
    _users: storedUsers,
    _sessions: storedSessions,
    _resetTokens: storedResetTokens,
    select: () => ({
      from: (table: unknown) => {
        const rows = getStore(table);
        return {
          where: (whereExpr?: SQL) => ({
            limit: async (count: number) =>
              rows
                .filter((row) => matchesWhere(table, row, whereExpr))
                .slice(0, count),
          }),
          innerJoin: (joinTable: unknown) => ({
            where: (whereExpr?: SQL) => ({
              limit: async (count: number) => {
                if (table === sessions && joinTable === users) {
                  const matched = storedSessions
                    .filter((s) =>
                      matchesWhere(
                        sessions,
                        s as unknown as Record<string, unknown>,
                        whereExpr
                      )
                    )
                    .map((s) => {
                      const u = storedUsers.find((usr) => usr.id === s.userId);
                      return u ? { user: u } : null;
                    })
                    .filter((entry): entry is { user: FakeUserRecord } => entry !== null);
                  return matched.slice(0, count);
                }
                return [];
              },
            }),
          }),
        };
      },
    }),
    insert: (table: unknown) => ({
      values: async (row: Record<string, unknown>) => {
        if (table === users) {
          const user = row as unknown as FakeUserRecord;
          if (storedUsers.some((existing) => existing.email === user.email)) {
            throw new Error("UNIQUE constraint failed: users.email");
          }
          if (storedUsers.some((existing) => existing.npm === user.npm)) {
            throw new Error("UNIQUE constraint failed: users.npm");
          }
          storedUsers.push({ ...user });
          return;
        }
        if (table === sessions) {
          storedSessions.push({ ...(row as unknown as FakeSessionRecord) });
          return;
        }
        if (table === passwordResetTokens) {
          storedResetTokens.push({
            ...(row as unknown as FakeResetTokenRecord),
          });
          return;
        }
        throw new Error("Unsupported fake DB insert");
      },
    }),
    update: (table: unknown) => ({
      set: (updates: Record<string, unknown>) => ({
        where: async (whereExpr?: SQL) => {
          const rows = getStore(table);
          for (const row of rows) {
            if (matchesWhere(table, row, whereExpr)) {
              Object.assign(row, updates);
            }
          }
        },
      }),
    }),
    delete: (table: unknown) => ({
      where: async (whereExpr?: SQL) => {
        const rows = getStore(table);
        for (let i = rows.length - 1; i >= 0; i--) {
          if (matchesWhere(table, rows[i], whereExpr)) {
            rows.splice(i, 1);
          }
        }
      },
    }),
  };

  return db as unknown as AppDatabase & {
    _users: FakeUserRecord[];
    _sessions: FakeSessionRecord[];
    _resetTokens: FakeResetTokenRecord[];
  };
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

  it("validates registration prodiCode, derives prodi/jenjang, and rejects unknown or mismatched values", () => {
    const validWithOmittedJenjang = validateRegisterInput({
      email: "mhs@usk.ac.id",
      password: "password123",
      name: "Siti Aminah",
      npm: "2308107010010",
      prodiCode: "feb-d3-akuntansi",
      angkatan: 2023,
    });
    expect(validWithOmittedJenjang).toEqual({
      ok: true,
      data: {
        email: "mhs@usk.ac.id",
        password: "password123",
        name: "Siti Aminah",
        npm: "2308107010010",
        prodiCode: "feb-d3-akuntansi",
        prodi: "Akuntansi",
        angkatan: 2023,
        jenjang: "D3",
      },
    });

    expect(
      validateRegisterInput({
        email: "mhs@usk.ac.id",
        password: "password123",
        name: "Siti Aminah",
        npm: "2308107010010",
        prodiCode: "unknown-prodi-slug",
        angkatan: 2023,
      })
    ).toEqual({ ok: false, error: "Invalid prodiCode" });

    expect(
      validateRegisterInput({
        email: "mhs@usk.ac.id",
        password: "password123",
        name: "Siti Aminah",
        npm: "2308107010010",
        prodiCode: "fmipa-s1-informatika",
        angkatan: 2023,
        jenjang: "D3",
      })
    ).toEqual({ ok: false, error: "Jenjang does not match selected prodi" });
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

describe("registerUser, privacy, password reset & auth routes", () => {
  it("returns NPM_EXISTS when NPM is already registered", async () => {
    const db = createFakeAuthDb([
      { email: "existing@gmail.com", npm: "2308107010001" },
    ]);

    const result = await registerUser(db, {
      email: "newuser@gmail.com",
      password: "password123",
      name: "Budi",
      npm: "2308107010001",
      prodiCode: "fmipa-s1-informatika",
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
      prodiCode: "fmipa-s1-informatika",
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

  it("registers a new user with default privacy flags and role mapped from ADMIN_EMAILS", async () => {
    const db = createFakeAuthDb();

    const result = await registerUser(
      db,
      {
        email: "admin@gmail.com",
        password: "password123",
        name: "Admin Skapi",
        npm: "2308107010002",
        prodiCode: "fmipa-s1-informatika",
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
      expect(result.user.prodiCode).toBe("fmipa-s1-informatika");
      expect(result.user.prodi).toBe("Informatika");
      expect(result.user.isAnonymousName).toBe(false);
      expect(result.user.hideNpm).toBe(true);
      expect(result.user.rejectionCount).toBe(0);
      expect(result.user.pendingBlocked).toBe(false);
      expect("passwordHash" in result.user).toBe(false);
      expect(result.sessionToken.length).toBeGreaterThan(20);
    }
  });

  it("formats anonymous names deterministically and updates user privacy flags", async () => {
    expect(formatAnonymousName("a1b2c3d4-e5f6-7890-abcd-ef1234567890")).toBe(
      "Mahasiswa #A1B2"
    );
    expect(formatAnonymousName("a1b2c3d4-e5f6-7890-abcd-ef1234567890")).toBe(
      "Mahasiswa #A1B2"
    );

    expect(validatePrivacyInput({}).ok).toBe(false);
    expect(validatePrivacyInput({ isAnonymousName: "yes" }).ok).toBe(false);
    expect(validatePrivacyInput({ isAnonymousName: true })).toEqual({
      ok: true,
      data: { isAnonymousName: true },
    });

    const db = createFakeAuthDb([{ id: "user-privacy-1", hideNpm: true, isAnonymousName: false }]);
    const updated = await updateUserPrivacy(db, "user-privacy-1", {
      isAnonymousName: true,
      hideNpm: false,
    });
    expect(updated?.isAnonymousName).toBe(true);
    expect(updated?.hideNpm).toBe(false);
    expect(await updateUserPrivacy(db, "missing-user", { hideNpm: false })).toBeNull();
  });

  it("creates single-use password reset tokens, invalidates sessions, and rejects reuse or expiry", async () => {
    const db = createFakeAuthDb();
    const registered = await registerUser(
      db,
      {
        email: "student@usk.ac.id",
        password: "old-password-123",
        name: "Mahasiswa",
        npm: "2308107010055",
        prodiCode: "fmipa-s1-informatika",
        prodi: "Informatika",
        angkatan: 2023,
        jenjang: "S1",
      },
      undefined
    );
    expect(registered.ok).toBe(true);
    if (!registered.ok) return;

    const userId = registered.user.id;
    const oldSessionToken = registered.sessionToken;
    await expect(getAuthenticatedUser(db, oldSessionToken)).resolves.not.toBeNull();

    const { token } = await createPasswordResetToken(db, {
      targetUserId: userId,
      adminUserId: "admin-1",
    });

    const resetOk = await resetPasswordWithToken(db, {
      token,
      newPassword: "new-password-456",
    });
    expect(resetOk).toEqual({ ok: true });

    // Password updated and old sessions revoked
    const storedUser = db._users.find((u) => u.id === userId);
    expect(storedUser).toBeDefined();
    await expect(
      verifyPassword("new-password-456", storedUser!.passwordHash)
    ).resolves.toBe(true);
    await expect(getAuthenticatedUser(db, oldSessionToken)).resolves.toBeNull();

    // Reuse fails
    const reuseResult = await resetPasswordWithToken(db, {
      token,
      newPassword: "another-password-789",
    });
    expect(reuseResult.ok).toBe(false);

    // Expired token fails
    const expired = await createPasswordResetToken(db, {
      targetUserId: userId,
      adminUserId: "admin-1",
      ttlMs: -1000,
    });
    const expiredResult = await resetPasswordWithToken(db, {
      token: expired.token,
      newPassword: "another-password-789",
    });
    expect(expiredResult.ok).toBe(false);
  });

  it("returns HTTP 401 from GET /api/auth/me and PATCH /api/auth/privacy when session cookie is missing", async () => {
    const meRequest = new Request("http://localhost/api/auth/me", {
      method: "GET",
    });
    const meResponse = await getMe(meRequest);
    expect(meResponse.status).toBe(401);
    await expect(meResponse.json()).resolves.toEqual({ error: "Unauthorized" });

    const privacyRequest = new Request("http://localhost/api/auth/privacy", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isAnonymousName: true }),
    });
    const privacyResponse = await patchPrivacy(privacyRequest);
    expect(privacyResponse.status).toBe(401);
    await expect(privacyResponse.json()).resolves.toEqual({
      error: "Unauthorized",
    });
  });

  it("validates POST /api/auth/reset-password payload before touching DB", async () => {
    expect(validateResetPasswordInput({ token: "", newPassword: "123" }).ok).toBe(
      false
    );

    const badRequest = new Request("http://localhost/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "abc", newPassword: "short" }),
    });
    const response = await postResetPassword(badRequest);
    expect(response.status).toBe(400);
  });
});
