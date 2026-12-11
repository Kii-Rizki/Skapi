import { and, eq, gt, isNull, or } from "drizzle-orm";
import type { AppDatabase } from "@/db";
import {
  passwordResetTokens,
  sessions,
  users,
  type UserRow,
} from "@/db/schema";
import { getProdiByCode } from "@/domain/skpi/prodi";
import type { JenjangStudi } from "@/domain/skpi/types";

export const SESSION_COOKIE_NAME = "skapi_session";
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14;
export const DEFAULT_RESET_TOKEN_TTL_MS = 1000 * 60 * 60;
export const PBKDF2_ITERATIONS = 100_000;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NPM_PATTERN = /^\d{12,15}$/;
const MIN_ANGKATAN = 2015;
const MAX_ANGKATAN = 2035;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

export type UserRole = "student" | "admin";
export type PublicUser = Omit<UserRow, "passwordHash">;

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface RegisterInput {
  email: string;
  password: string;
  name: string;
  npm: string;
  prodiCode: string;
  prodi: string;
  angkatan: number;
  jenjang: JenjangStudi;
}

export interface PrivacyInput {
  isAnonymousName?: boolean;
  hideNpm?: boolean;
}

export interface ResetPasswordInput {
  token: string;
  newPassword: string;
}

export interface CreatePasswordResetTokenInput {
  targetUserId: string;
  adminUserId: string;
  ttlMs?: number;
}

export interface CreatePasswordResetTokenResult {
  token: string;
  expiresAt: Date;
}

export type ResetPasswordResult =
  | { ok: true }
  | { ok: false; error: string };

export interface LoginInput {
  email: string;
  password: string;
}

export type RegisterResult =
  | { ok: true; user: PublicUser; sessionToken: string }
  | { ok: false; code: "EMAIL_EXISTS" | "NPM_EXISTS"; error: string };

export type LoginResult =
  | { ok: true; user: PublicUser; sessionToken: string }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateRequiredText(
  raw: unknown,
  fieldLabel: string,
  maxLength = 120
): ValidationResult<string> {
  if (typeof raw !== "string") {
    return { ok: false, error: `${fieldLabel} is required` };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: `${fieldLabel} is required` };
  }
  if (trimmed.length > maxLength) {
    return {
      ok: false,
      error: `${fieldLabel} must be at most ${maxLength} characters`,
    };
  }
  return { ok: true, data: trimmed };
}

export function validateEmail(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string") {
    return { ok: false, error: "Email is required" };
  }
  const normalized = raw.trim().toLowerCase();
  if (
    normalized.length === 0 ||
    normalized.length > 254 ||
    !EMAIL_PATTERN.test(normalized)
  ) {
    return { ok: false, error: "Invalid email format" };
  }
  return { ok: true, data: normalized };
}

export function validateNpm(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string") {
    return { ok: false, error: "NPM is required" };
  }
  const trimmed = raw.trim();
  if (!NPM_PATTERN.test(trimmed)) {
    return { ok: false, error: "NPM must be 12 to 15 digits" };
  }
  return { ok: true, data: trimmed };
}

export function validateJenjang(raw: unknown): ValidationResult<JenjangStudi> {
  if (raw === "S1" || raw === "D3") {
    return { ok: true, data: raw };
  }
  return { ok: false, error: "Jenjang must be S1 or D3" };
}

export function validateAngkatan(raw: unknown): ValidationResult<number> {
  const parsed =
    typeof raw === "number"
      ? raw
      : typeof raw === "string" && /^\d+$/.test(raw.trim())
        ? Number(raw.trim())
        : Number.NaN;

  if (
    !Number.isInteger(parsed) ||
    parsed < MIN_ANGKATAN ||
    parsed > MAX_ANGKATAN
  ) {
    return {
      ok: false,
      error: `Angkatan must be an integer between ${MIN_ANGKATAN} and ${MAX_ANGKATAN}`,
    };
  }
  return { ok: true, data: parsed };
}

export function validatePassword(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string") {
    return { ok: false, error: "Password is required" };
  }
  if (raw.length < MIN_PASSWORD_LENGTH || raw.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters`,
    };
  }
  return { ok: true, data: raw };
}

export function validateRegisterInput(
  payload: unknown
): ValidationResult<RegisterInput> {
  if (!isRecord(payload)) {
    return { ok: false, error: "Invalid registration payload" };
  }

  const email = validateEmail(payload.email);
  if (!email.ok) return email;

  const password = validatePassword(payload.password);
  if (!password.ok) return password;

  const name = validateRequiredText(payload.name, "Name");
  if (!name.ok) return name;

  const npm = validateNpm(payload.npm);
  if (!npm.ok) return npm;

  if (typeof payload.prodiCode !== "string" || payload.prodiCode.trim().length === 0) {
    return { ok: false, error: "Invalid prodiCode" };
  }
  const prodiOption = getProdiByCode(payload.prodiCode);
  if (!prodiOption) {
    return { ok: false, error: "Invalid prodiCode" };
  }

  const angkatan = validateAngkatan(payload.angkatan);
  if (!angkatan.ok) return angkatan;

  let resolvedJenjang: JenjangStudi = prodiOption.jenjang;
  if (payload.jenjang !== undefined) {
    const jenjang = validateJenjang(payload.jenjang);
    if (!jenjang.ok) return jenjang;
    if (jenjang.data !== prodiOption.jenjang) {
      return { ok: false, error: "Jenjang does not match selected prodi" };
    }
    resolvedJenjang = jenjang.data;
  }

  return {
    ok: true,
    data: {
      email: email.data,
      password: password.data,
      name: name.data,
      npm: npm.data,
      prodiCode: prodiOption.code,
      prodi: prodiOption.name,
      angkatan: angkatan.data,
      jenjang: resolvedJenjang,
    },
  };
}

export function validatePrivacyInput(
  payload: unknown
): ValidationResult<PrivacyInput> {
  if (!isRecord(payload)) {
    return { ok: false, error: "Invalid privacy payload" };
  }

  const result: PrivacyInput = {};
  if (payload.isAnonymousName !== undefined) {
    if (typeof payload.isAnonymousName !== "boolean") {
      return { ok: false, error: "isAnonymousName must be a boolean" };
    }
    result.isAnonymousName = payload.isAnonymousName;
  }

  if (payload.hideNpm !== undefined) {
    if (typeof payload.hideNpm !== "boolean") {
      return { ok: false, error: "hideNpm must be a boolean" };
    }
    result.hideNpm = payload.hideNpm;
  }

  if (
    result.isAnonymousName === undefined &&
    result.hideNpm === undefined
  ) {
    return { ok: false, error: "At least one privacy field is required" };
  }

  return { ok: true, data: result };
}

export function validateResetPasswordInput(
  payload: unknown
): ValidationResult<ResetPasswordInput> {
  if (!isRecord(payload)) {
    return { ok: false, error: "Invalid reset password payload" };
  }

  const token = validateRequiredText(payload.token, "Token", 512);
  if (!token.ok) return token;

  const newPassword = validatePassword(payload.newPassword);
  if (!newPassword.ok) return newPassword;

  return {
    ok: true,
    data: {
      token: token.data,
      newPassword: newPassword.data,
    },
  };
}

export function validateLoginInput(
  payload: unknown
): ValidationResult<LoginInput> {
  if (!isRecord(payload)) {
    return { ok: false, error: "Invalid login payload" };
  }

  const email = validateEmail(payload.email);
  if (!email.ok) return email;

  if (typeof payload.password !== "string" || payload.password.length === 0) {
    return { ok: false, error: "Password is required" };
  }

  return {
    ok: true,
    data: {
      email: email.data,
      password: payload.password,
    },
  };
}

export function parseAdminEmails(raw?: string): Set<string> {
  if (!raw) {
    return new Set();
  }
  const emails = raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
  return new Set(emails);
}

export function resolveUserRole(
  email: string,
  adminEmailsRaw?: string
): UserRole {
  const adminSet = parseAdminEmails(adminEmailsRaw);
  return adminSet.has(email.trim().toLowerCase()) ? "admin" : "student";
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(encoded: string): Uint8Array | null {
  try {
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePbkdf2Bits(
  password: string,
  salt: Uint8Array,
  iterations: number,
  byteLength: number
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    byteLength * 8
  );

  return new Uint8Array(derived);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await derivePbkdf2Bits(
    password,
    salt,
    PBKDF2_ITERATIONS,
    32
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(derived)}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 4) {
    return false;
  }

  const [scheme, iterationsRaw, saltB64, hashB64] = parts;
  if (scheme !== "pbkdf2_sha256") {
    return false;
  }

  const iterations = Number(iterationsRaw);
  if (
    !Number.isInteger(iterations) ||
    iterations <= 0 ||
    iterations > PBKDF2_ITERATIONS
  ) {
    return false;
  }

  const salt = base64ToBytes(saltB64);
  const expected = base64ToBytes(hashB64);
  if (!salt || !expected || salt.length === 0 || expected.length === 0) {
    return false;
  }

  const actual = await derivePbkdf2Bits(
    password,
    salt,
    iterations,
    expected.length
  );
  return constantTimeEqual(actual, expected);
}

export function generateSessionToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return bytesToBase64Url(bytes);
}

export async function hashSessionToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token)
  );
  return bytesToHex(new Uint8Array(digest));
}

export function buildSessionCookieHeader(
  token: string,
  isSecure: boolean
): string {
  const maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000);
  const secureFlag = isSecure ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secureFlag}`;
}

export function buildClearSessionCookieHeader(isSecure: boolean): string {
  const secureFlag = isSecure ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`;
}

export function extractSessionTokenFromCookieHeader(
  cookieHeader: string | null | undefined
): string | null {
  if (!cookieHeader) {
    return null;
  }

  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const separatorIndex = pair.indexOf("=");
    if (separatorIndex <= 0) {
      continue;
    }
    const name = pair.slice(0, separatorIndex).trim();
    if (name !== SESSION_COOKIE_NAME) {
      continue;
    }
    const rawValue = pair.slice(separatorIndex + 1).trim();
    if (rawValue.length === 0) {
      return null;
    }
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }
  return null;
}

export function isSecureRequest(request: Request): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0].trim().toLowerCase() === "https";
  }
  return new URL(request.url).protocol === "https:";
}

function toPublicUser(user: UserRow): PublicUser {
  const { passwordHash: _passwordHash, ...publicUser } = user;
  return publicUser;
}

export function formatAnonymousName(userId: string): string {
  const hexOnly = userId.replace(/-/g, "").replace(/[^0-9a-fA-F]/g, "");
  const suffix = (hexOnly.slice(0, 4) || "0000").toUpperCase().padEnd(4, "0");
  return `Mahasiswa #${suffix}`;
}

function getUniqueConstraintField(error: unknown): "email" | "npm" | null {
  const messages: string[] = [];
  if (error instanceof Error) {
    messages.push(error.message);
    if (error.cause instanceof Error) {
      messages.push(error.cause.message);
    }
  } else if (typeof error === "string") {
    messages.push(error);
  }

  const combined = messages.join(" ").toLowerCase();
  if (!combined.includes("unique")) {
    return null;
  }
  if (combined.includes("users.email") || combined.includes("users_email_unique")) {
    return "email";
  }
  if (combined.includes("users.npm") || combined.includes("users_npm_unique")) {
    return "npm";
  }
  return null;
}

async function createSessionForUser(
  db: AppDatabase,
  userId: string,
  now: Date
): Promise<string> {
  const sessionToken = generateSessionToken();
  const tokenHash = await hashSessionToken(sessionToken);
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    id: tokenHash,
    userId,
    expiresAt,
    createdAt: now,
  });

  return sessionToken;
}

export async function registerUser(
  db: AppDatabase,
  input: RegisterInput,
  adminEmailsRaw?: string
): Promise<RegisterResult> {
  const existing = await db
    .select({
      email: users.email,
      npm: users.npm,
    })
    .from(users)
    .where(or(eq(users.email, input.email), eq(users.npm, input.npm)))
    .limit(2);

  for (const row of existing) {
    if (row.email === input.email) {
      return {
        ok: false,
        code: "EMAIL_EXISTS",
        error: "Email is already registered",
      };
    }
    if (row.npm === input.npm) {
      return {
        ok: false,
        code: "NPM_EXISTS",
        error: "NPM is already registered",
      };
    }
  }

  const now = new Date();
  const passwordHash = await hashPassword(input.password);
  const role = resolveUserRole(input.email, adminEmailsRaw);
  const newUser: UserRow = {
    id: crypto.randomUUID(),
    email: input.email,
    passwordHash,
    name: input.name,
    npm: input.npm,
    prodi: input.prodi,
    prodiCode: input.prodiCode,
    angkatan: input.angkatan,
    jenjang: input.jenjang,
    role,
    isAnonymousName: false,
    hideNpm: true,
    rejectionCount: 0,
    pendingBlocked: false,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await db.insert(users).values(newUser);
  } catch (error) {
    const conflictField = getUniqueConstraintField(error);
    if (conflictField === "email") {
      return {
        ok: false,
        code: "EMAIL_EXISTS",
        error: "Email is already registered",
      };
    }
    if (conflictField === "npm") {
      return {
        ok: false,
        code: "NPM_EXISTS",
        error: "NPM is already registered",
      };
    }
    throw error;
  }

  const sessionToken = await createSessionForUser(db, newUser.id, now);
  return {
    ok: true,
    user: toPublicUser(newUser),
    sessionToken,
  };
}

export async function loginUser(
  db: AppDatabase,
  input: LoginInput,
  adminEmailsRaw?: string
): Promise<LoginResult> {
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);

  const user = rows[0];
  if (!user) {
    return { ok: false, error: "Invalid email or password" };
  }

  const passwordMatches = await verifyPassword(
    input.password,
    user.passwordHash
  );
  if (!passwordMatches) {
    return { ok: false, error: "Invalid email or password" };
  }

  const now = new Date();
  let effectiveUser = user;
  const resolvedRole = resolveUserRole(user.email, adminEmailsRaw);
  if (resolvedRole === "admin" && user.role !== "admin") {
    await db
      .update(users)
      .set({ role: "admin", updatedAt: now })
      .where(eq(users.id, user.id));
    effectiveUser = { ...user, role: "admin", updatedAt: now };
  }

  const sessionToken = await createSessionForUser(db, user.id, now);
  return {
    ok: true,
    user: toPublicUser(effectiveUser),
    sessionToken,
  };
}

export async function getAuthenticatedUser(
  db: AppDatabase,
  sessionToken: string
): Promise<PublicUser | null> {
  if (!sessionToken) {
    return null;
  }

  const tokenHash = await hashSessionToken(sessionToken);
  const now = new Date();

  const rows = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.id, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);

  const match = rows[0];
  if (!match) {
    return null;
  }

  return toPublicUser(match.user);
}

export async function authenticateRequest(
  db: AppDatabase,
  request: Request
): Promise<PublicUser | null> {
  const token = extractSessionTokenFromCookieHeader(
    request.headers.get("cookie")
  );
  if (!token) {
    return null;
  }
  return getAuthenticatedUser(db, token);
}

export async function logoutSession(
  db: AppDatabase,
  sessionToken: string
): Promise<void> {
  if (!sessionToken) {
    return;
  }
  const tokenHash = await hashSessionToken(sessionToken);
  await db.delete(sessions).where(eq(sessions.id, tokenHash));
}

export async function updateUserPrivacy(
  db: AppDatabase,
  userId: string,
  input: PrivacyInput
): Promise<PublicUser | null> {
  const now = new Date();
  const updates: Partial<typeof users.$inferInsert> = {
    updatedAt: now,
  };

  if (input.isAnonymousName !== undefined) {
    updates.isAnonymousName = input.isAnonymousName;
  }
  if (input.hideNpm !== undefined) {
    updates.hideNpm = input.hideNpm;
  }

  await db.update(users).set(updates).where(eq(users.id, userId));

  const rows = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const updated = rows[0];
  return updated ? toPublicUser(updated) : null;
}

export async function createPasswordResetToken(
  db: AppDatabase,
  input: CreatePasswordResetTokenInput
): Promise<CreatePasswordResetTokenResult> {
  const token = generateSessionToken();
  const tokenHash = await hashSessionToken(token);
  const now = new Date();
  const ttlMs = input.ttlMs ?? DEFAULT_RESET_TOKEN_TTL_MS;
  const expiresAt = new Date(now.getTime() + ttlMs);

  await db.insert(passwordResetTokens).values({
    id: crypto.randomUUID(),
    userId: input.targetUserId,
    tokenHash,
    createdByAdminId: input.adminUserId,
    expiresAt,
    usedAt: null,
    createdAt: now,
  });

  return { token, expiresAt };
}

export async function resetPasswordWithToken(
  db: AppDatabase,
  input: ResetPasswordInput
): Promise<ResetPasswordResult> {
  const tokenHash = await hashSessionToken(input.token);
  const now = new Date();

  const rows = await db
    .select()
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.tokenHash, tokenHash),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, now)
      )
    )
    .limit(1);

  const resetRow = rows[0];
  if (
    !resetRow ||
    resetRow.usedAt !== null ||
    resetRow.expiresAt.getTime() <= now.getTime()
  ) {
    return { ok: false, error: "Invalid or expired reset token" };
  }

  const passwordHash = await hashPassword(input.newPassword);

  await db
    .update(passwordResetTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(passwordResetTokens.id, resetRow.id),
        isNull(passwordResetTokens.usedAt)
      )
    );

  await db
    .update(users)
    .set({ passwordHash, updatedAt: now })
    .where(eq(users.id, resetRow.userId));

  await db.delete(sessions).where(eq(sessions.userId, resetRow.userId));

  return { ok: true };
}
