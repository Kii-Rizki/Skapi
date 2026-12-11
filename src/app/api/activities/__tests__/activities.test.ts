import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppDatabase } from "@/db";
import {
  activityEntries,
  proofFiles,
  sessions,
  users,
  type ActivityEntryRow,
  type ProofFileRow,
  type SessionRow,
  type UserRow,
} from "@/db/schema";
import {
  MAX_LOKASI_LENGTH,
  MAX_PROOF_FILE_BYTES,
  buildProofStorageKey,
  computeSha256Hex,
  suggestActivityNameFromFilename,
  validateCreateActivityInput,
  validatePatchActivityInput,
  validatePdfUploadFile,
} from "@/lib/activities";
import { SESSION_COOKIE_NAME, hashSessionToken } from "@/lib/auth";
import {
  R2StorageAdapter,
  SupabaseStorageAdapter,
  createStorageAdapter,
} from "@/lib/storage";

const dbControl = vi.hoisted(() => ({
  getDb: async (): Promise<AppDatabase> => {
    throw new Error("Mock DB not configured");
  },
  getDbAndEnv: async (): Promise<{ db: AppDatabase; env: CloudflareEnv }> => {
    throw new Error("Mock DB/Env not configured");
  },
}));

vi.mock("@/db", () => ({
  getDb: () => dbControl.getDb(),
  getDbAndEnv: () => dbControl.getDbAndEnv(),
}));

import { GET as getActivities, POST as postActivities } from "../route";
import {
  DELETE as deleteActivityById,
  GET as getActivityById,
  PATCH as patchActivityById,
} from "../[id]/route";
import { POST as postUploads } from "../../uploads/route";
import { POST as postBulkDraft } from "../../uploads/bulk-draft/route";
import { GET as getAutocomplete } from "../../autocomplete/route";

const sqliteDialect = new SQLiteSyncDialect();

function makePdfBytes(label: string, extraBytes = 0): Uint8Array<ArrayBuffer> {
  const header = new TextEncoder().encode(`%PDF-1.4\n% ${label}\n%%EOF\n`);
  const length = header.length + Math.max(0, extraBytes);
  const out = new Uint8Array(new ArrayBuffer(length));
  out.set(header, 0);
  return out;
}

function createFakeR2Bucket(): R2Bucket & {
  _objects: Map<
    string,
    {
      body: Uint8Array;
      contentType?: string;
      customMetadata?: Record<string, string>;
    }
  >;
} {
  const objects = new Map<
    string,
    {
      body: Uint8Array;
      contentType?: string;
      customMetadata?: Record<string, string>;
    }
  >();

  const bucket = {
    _objects: objects,
    put: async (
      key: string,
      value: ArrayBuffer | ArrayBufferView | string | ReadableStream | Blob | null,
      options?: R2PutOptions
    ) => {
      let bytes: Uint8Array;
      if (value instanceof Uint8Array) {
        bytes = new Uint8Array(value);
      } else if (ArrayBuffer.isView(value)) {
        bytes = new Uint8Array(
          value.buffer.slice(
            value.byteOffset,
            value.byteOffset + value.byteLength
          )
        );
      } else if (value instanceof ArrayBuffer) {
        bytes = new Uint8Array(value);
      } else if (typeof value === "string") {
        bytes = new TextEncoder().encode(value);
      } else {
        bytes = new Uint8Array(0);
      }
      const httpMeta =
        options?.httpMetadata && !(options.httpMetadata instanceof Headers)
          ? options.httpMetadata
          : undefined;
      objects.set(key, {
        body: bytes,
        contentType: httpMeta?.contentType,
        customMetadata: options?.customMetadata,
      });
      return null;
    },
    get: async (key: string) => {
      const entry = objects.get(key);
      if (!entry) {
        return null;
      }
      return {
        key,
        size: entry.body.byteLength,
        httpMetadata: entry.contentType
          ? { contentType: entry.contentType }
          : undefined,
        customMetadata: entry.customMetadata,
        arrayBuffer: async () =>
          entry.body.buffer.slice(
            entry.body.byteOffset,
            entry.body.byteOffset + entry.body.byteLength
          ),
      };
    },
    delete: async (keys: string | string[]) => {
      if (Array.isArray(keys)) {
        for (const k of keys) objects.delete(k);
      } else {
        objects.delete(keys);
      }
    },
  };

  return bucket as unknown as R2Bucket & {
    _objects: Map<
      string,
      {
        body: Uint8Array;
        contentType?: string;
        customMetadata?: Record<string, string>;
      }
    >;
  };
}

function sqlLikeToRegExp(pattern: string): RegExp {
  let regex = "^";
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "\\" && i + 1 < pattern.length) {
      i += 1;
      regex += pattern[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    } else if (ch === "%") {
      regex += ".*";
    } else if (ch === "_") {
      regex += ".";
    } else {
      regex += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
  }
  regex += "$";
  return new RegExp(regex, "i");
}

function toTimestampMs(value: unknown): number {
  return value instanceof Date ? value.getTime() : Number(value);
}

function extractInClauseParams(
  sqlText: string,
  columnPattern: string,
  params: unknown[],
  startIndex: number
): { values: unknown[]; nextIndex: number } {
  const escaped = columnPattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`${escaped}\\s+in\\s*\\(([^)]+)\\)`, "i").exec(
    sqlText
  );
  if (!match) {
    return { values: [], nextIndex: startIndex };
  }
  const placeholderCount = (match[1].match(/\?/g) ?? []).length;
  return {
    values: params.slice(startIndex, startIndex + placeholderCount),
    nextIndex: startIndex + placeholderCount,
  };
}

function createFakeActivitiesDb(): AppDatabase & {
  _users: UserRow[];
  _sessions: SessionRow[];
  _activities: ActivityEntryRow[];
  _proofs: ProofFileRow[];
} {
  const storedUsers: UserRow[] = [];
  const storedSessions: SessionRow[] = [];
  const storedActivities: ActivityEntryRow[] = [];
  const storedProofs: ProofFileRow[] = [];

  function matchesWhere(
    table: unknown,
    row: Record<string, unknown>,
    whereExpr?: SQL
  ): boolean {
    if (!whereExpr) return true;
    const { sql: rawSql, params } = sqliteDialect.sqlToQuery(whereExpr);

    if (table === sessions) {
      if (
        rawSql.includes('"sessions"."id"') &&
        rawSql.includes('"sessions"."expires_at"')
      ) {
        return (
          row.id === params[0] &&
          toTimestampMs(row.expiresAt) > toTimestampMs(params[1])
        );
      }
    }

    if (table === activityEntries) {
      let paramIdx = 0;
      const checks: boolean[] = [];

      // Parse sequentially by appearance order in SQL
      const clauseRegex =
        /"activity_entries"\."(id|user_id|trust_status|nama_kegiatan|lokasi)"\s*(=|!=|<>|\s+in\s*\([^)]+\)|\s+like\s+\?)/gi;
      let match: RegExpExecArray | null;
      while ((match = clauseRegex.exec(rawSql)) !== null) {
        const col = match[1];
        const op = match[2].trim().toLowerCase();
        const prop =
          col === "user_id"
            ? "userId"
            : col === "trust_status"
              ? "trustStatus"
              : col === "nama_kegiatan"
                ? "namaKegiatan"
                : col;

        if (op === "=") {
          checks.push(row[prop] === params[paramIdx++]);
        } else if (op === "!=" || op === "<>") {
          checks.push(row[prop] !== params[paramIdx++]);
        } else if (op.startsWith("in")) {
          const placeholderCount = (op.match(/\?/g) ?? []).length;
          const allowed = params.slice(paramIdx, paramIdx + placeholderCount);
          paramIdx += placeholderCount;
          checks.push(allowed.includes(row[prop]));
        } else if (op.startsWith("like")) {
          const pattern = String(params[paramIdx++]);
          const re = sqlLikeToRegExp(pattern);
          checks.push(re.test(String(row[prop] ?? "")));
        }
      }

      if (checks.length > 0) {
        return checks.every(Boolean);
      }
    }

    if (table === proofFiles) {
      let paramIdx = 0;
      const checks: boolean[] = [];
      const clauseRegex =
        /"proof_files"\."(id|user_id|activity_entry_id|sha256)"\s*(=|\s+in\s*\([^)]+\))/gi;
      let match: RegExpExecArray | null;
      while ((match = clauseRegex.exec(rawSql)) !== null) {
        const col = match[1];
        const op = match[2].trim().toLowerCase();
        const prop =
          col === "user_id"
            ? "userId"
            : col === "activity_entry_id"
              ? "activityEntryId"
              : col;
        if (op === "=") {
          checks.push(row[prop] === params[paramIdx++]);
        } else if (op.startsWith("in")) {
          const { values, nextIndex } = extractInClauseParams(
            match[0],
            `"proof_files"."${col}"`,
            params,
            paramIdx
          );
          paramIdx = nextIndex;
          checks.push(values.includes(row[prop]));
        }
      }
      if (checks.length > 0) {
        return checks.every(Boolean);
      }
    }

    return true;
  }

  function getStore(table: unknown): Record<string, unknown>[] {
    if (table === users) return storedUsers as unknown as Record<string, unknown>[];
    if (table === sessions) return storedSessions as unknown as Record<string, unknown>[];
    if (table === activityEntries) {
      return storedActivities as unknown as Record<string, unknown>[];
    }
    if (table === proofFiles) {
      return storedProofs as unknown as Record<string, unknown>[];
    }
    throw new Error("Unsupported fake DB table");
  }

  const db = {
    _users: storedUsers,
    _sessions: storedSessions,
    _activities: storedActivities,
    _proofs: storedProofs,
    select: (projection?: Record<string, unknown>) => ({
      from: (table: unknown) => {
        const rows = getStore(table);

        function buildQueryChain(whereExpr?: SQL) {
          const filtered = rows
            .filter((row) => matchesWhere(table, row, whereExpr))
            .map((row) => ({ ...row }));

          const executeWithOrderAndLimit = (
            orderSpec?: unknown,
            limitCount?: number,
            groupCol?: unknown
          ) => {
            let result: Record<string, unknown>[] = filtered;

            if (groupCol && projection && "value" in projection && "count" in projection) {
              const colObj = groupCol as { name?: string };
              const prop =
                colObj.name === "nama_kegiatan"
                  ? "namaKegiatan"
                  : colObj.name === "lokasi"
                    ? "lokasi"
                    : colObj.name ?? "value";
              const counts = new Map<string, number>();
              for (const row of filtered) {
                const val = String(row[prop] ?? "");
                counts.set(val, (counts.get(val) ?? 0) + 1);
              }
              result = [...counts.entries()].map(([value, count]) => ({
                value,
                count,
              }));
              result.sort((a, b) => {
                const countDiff = Number(b.count) - Number(a.count);
                if (countDiff !== 0) return countDiff;
                return String(a.value).localeCompare(String(b.value));
              });
            } else if (orderSpec) {
              if (table === activityEntries) {
                result.sort(
                  (a, b) =>
                    toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)
                );
              } else if (table === proofFiles) {
                result.sort(
                  (a, b) =>
                    toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt)
                );
              }
            }

            if (typeof limitCount === "number") {
              result = result.slice(0, limitCount);
            }
            return result;
          };

          const chain = {
            then: (
              onFulfilled?: (v: Record<string, unknown>[]) => unknown,
              onRejected?: (e: unknown) => unknown
            ) =>
              Promise.resolve(executeWithOrderAndLimit()).then(
                onFulfilled,
                onRejected
              ),
            limit: async (count: number) =>
              executeWithOrderAndLimit(undefined, count),
            orderBy: (...orderArgs: unknown[]) => {
              const ordered = {
                then: (
                  onFulfilled?: (v: Record<string, unknown>[]) => unknown,
                  onRejected?: (e: unknown) => unknown
                ) =>
                  Promise.resolve(
                    executeWithOrderAndLimit(orderArgs[0])
                  ).then(onFulfilled, onRejected),
                limit: async (count: number) =>
                  executeWithOrderAndLimit(orderArgs[0], count),
              };
              return ordered;
            },
            groupBy: (groupCol: unknown) => ({
              orderBy: (...orderArgs: unknown[]) => ({
                limit: async (count: number) =>
                  executeWithOrderAndLimit(orderArgs[0], count, groupCol),
              }),
            }),
          };

          return chain;
        }

        return {
          where: (whereExpr?: SQL) => buildQueryChain(whereExpr),
          innerJoin: (joinTable: unknown) => ({
            where: (whereExpr?: SQL) => ({
              limit: async (count: number) => {
                if (table === sessions && joinTable === users) {
                  return storedSessions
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
                    .filter((entry): entry is { user: UserRow } => entry !== null)
                    .slice(0, count);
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
        const store = getStore(table);
        if (table === proofFiles) {
          const dup = store.find(
            (existing) =>
              existing.userId === row.userId && existing.sha256 === row.sha256
          );
          if (dup) {
            throw new Error(
              "UNIQUE constraint failed: proof_files.user_id, proof_files.sha256"
            );
          }
        }
        store.push({ ...row });
      },
    }),
    update: (table: unknown) => ({
      set: (updates: Record<string, unknown>) => ({
        where: async (whereExpr?: SQL) => {
          const store = getStore(table);
          for (const row of store) {
            if (matchesWhere(table, row, whereExpr)) {
              Object.assign(row, updates);
            }
          }
        },
      }),
    }),
    delete: (table: unknown) => ({
      where: async (whereExpr?: SQL) => {
        const store = getStore(table);
        for (let i = store.length - 1; i >= 0; i--) {
          if (matchesWhere(table, store[i], whereExpr)) {
            store.splice(i, 1);
          }
        }
      },
    }),
  };

  return db as unknown as AppDatabase & {
    _users: UserRow[];
    _sessions: SessionRow[];
    _activities: ActivityEntryRow[];
    _proofs: ProofFileRow[];
  };
}

async function seedUserAndSession(
  db: ReturnType<typeof createFakeActivitiesDb>,
  userId = "user-1",
  token = "test-session-token-1"
): Promise<string> {
  const now = new Date();
  db._users.push({
    id: userId,
    email: `${userId}@usk.ac.id`,
    passwordHash: "hash",
    name: `Student ${userId}`,
    npm: `23081070100${userId.slice(-2).padStart(2, "0")}`,
    prodi: "Informatika",
    prodiCode: "fmipa-s1-informatika",
    angkatan: 2023,
    jenjang: "S1",
    role: "student",
    isAnonymousName: false,
    hideNpm: true,
    rejectionCount: 0,
    pendingBlocked: false,
    createdAt: now,
    updatedAt: now,
  });

  db._sessions.push({
    id: await hashSessionToken(token),
    userId,
    expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
    createdAt: now,
  });

  return `${SESSION_COOKIE_NAME}=${token}`;
}

describe("StorageAdapter (R2, Supabase, factory)", () => {
  it("puts, gets, returns null when missing, and deletes via R2StorageAdapter", async () => {
    const bucket = createFakeR2Bucket();
    const adapter = new R2StorageAdapter(bucket);
    const bytes = makePdfBytes("r2-test");

    expect(adapter.provider).toBe("r2");
    await expect(adapter.get("proofs/u1/missing.pdf")).resolves.toBeNull();

    await adapter.put({
      key: "proofs/u1/p1.pdf",
      body: bytes,
      contentType: "application/pdf",
      customMetadata: { userId: "u1" },
    });

    const fetched = await adapter.get("proofs/u1/p1.pdf");
    expect(fetched).not.toBeNull();
    expect(fetched?.contentType).toBe("application/pdf");
    expect(fetched?.size).toBe(bytes.byteLength);
    expect(fetched?.body).toEqual(bytes);
    expect(bucket._objects.get("proofs/u1/p1.pdf")?.customMetadata).toEqual({
      userId: "u1",
    });

    await adapter.delete("proofs/u1/p1.pdf");
    await expect(adapter.get("proofs/u1/p1.pdf")).resolves.toBeNull();
  });

  it("puts, gets, handles 404, and deletes via SupabaseStorageAdapter REST API", async () => {
    const calls: { url: string; method: string; headers: Record<string, string> }[] =
      [];
    const payloadBytes = makePdfBytes("supabase-test");
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url, method, headers });

      if (method === "POST") {
        return new Response(JSON.stringify({ Key: "ok" }), { status: 200 });
      }
      if (method === "GET") {
        if (url.endsWith("/missing.pdf")) {
          return new Response("Not Found", { status: 404 });
        }
        return new Response(
          payloadBytes.buffer.slice(
            payloadBytes.byteOffset,
            payloadBytes.byteOffset + payloadBytes.byteLength
          ) as ArrayBuffer,
          {
            status: 200,
            headers: { "Content-Type": "application/pdf" },
          }
        );
      }
      if (method === "DELETE") {
        if (url.endsWith("/missing.pdf")) {
          return new Response("Not Found", { status: 404 });
        }
        if (url.endsWith("/server-error.pdf")) {
          return new Response("Internal Error", { status: 500 });
        }
        return new Response("", { status: 200 });
      }
      return new Response("Method Not Allowed", { status: 405 });
    };

    const adapter = new SupabaseStorageAdapter({
      url: "https://proj.supabase.co///",
      serviceRoleKey: "sb-secret-key",
      bucket: "skapi-proofs",
      fetchFn: mockFetch,
    });

    expect(adapter.provider).toBe("supabase");

    await adapter.put({
      key: "proofs/u1/file 1.pdf",
      body: payloadBytes,
      contentType: "application/pdf",
    });

    expect(calls[0]).toMatchObject({
      url: "https://proj.supabase.co/storage/v1/object/skapi-proofs/proofs/u1/file%201.pdf",
      method: "POST",
      headers: {
        Authorization: "Bearer sb-secret-key",
        apikey: "sb-secret-key",
        "Content-Type": "application/pdf",
        "x-upsert": "true",
      },
    });

    const fetched = await adapter.get("proofs/u1/file 1.pdf");
    expect(fetched?.contentType).toBe("application/pdf");
    expect(fetched?.body).toEqual(payloadBytes);

    await expect(adapter.get("proofs/u1/missing.pdf")).resolves.toBeNull();
    await expect(adapter.delete("proofs/u1/missing.pdf")).resolves.toBeUndefined();
    await expect(adapter.delete("proofs/u1/server-error.pdf")).rejects.toThrow(
      /500/
    );
  });

  it("selects adapter from env and throws on missing config or unknown provider", () => {
    const bucket = createFakeR2Bucket();

    const defaultR2 = createStorageAdapter({ PROOFS_BUCKET: bucket });
    expect(defaultR2.provider).toBe("r2");

    const explicitSupa = createStorageAdapter({
      STORAGE_PROVIDER: " Supabase ",
      SUPABASE_URL: "https://proj.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service-key",
    });
    expect(explicitSupa.provider).toBe("supabase");

    expect(() => createStorageAdapter({})).toThrow(/PROOFS_BUCKET/);
    expect(() =>
      createStorageAdapter({ STORAGE_PROVIDER: "supabase" })
    ).toThrow(/SUPABASE_URL/);
    expect(() =>
      createStorageAdapter({ STORAGE_PROVIDER: "s3" })
    ).toThrow(/Unsupported STORAGE_PROVIDER/);
  });
});

describe("Activity and PDF validation", () => {
  it("enforces 490-char lokasi limit, unknown catalogKey, and preserves 237 vs 252 with server-side bobot", () => {
    const valid490 = validateCreateActivityInput({
      catalogKey: "pilihan:4:9:1:237",
      tahunAjaran: 2025,
      academicTerm: "2025-ganjil",
      semesterIndex: 5,
      namaKegiatan: "Hibah Pengabdian Internasional",
      lokasi: "A".repeat(MAX_LOKASI_LENGTH),
      bobot: 9999,
      trustStatus: "verified",
    });

    expect(valid490.ok).toBe(true);
    if (valid490.ok) {
      expect(valid490.data.bobot).toBe(70);
      expect(valid490.data.partisipasiId).toBe(237);
      expect(valid490.data.kategori).toBe("pilihan");
    }

    const valid252 = validateCreateActivityInput({
      catalogKey: "pilihan:4:9:1:252",
      tahunAjaran: 2025,
      academicTerm: "2025-ganjil",
      semesterIndex: 5,
      namaKegiatan: "Hibah Pengabdian Internasional 2",
      lokasi: "Banda Aceh",
    });
    expect(valid252.ok).toBe(true);
    if (valid252.ok) {
      expect(valid252.data.bobot).toBe(70);
      expect(valid252.data.partisipasiId).toBe(252);
    }

    const tooLongLokasi = validateCreateActivityInput({
      catalogKey: "wajib:1",
      tahunAjaran: 2025,
      academicTerm: "2025-ganjil",
      semesterIndex: 1,
      namaKegiatan: "Pakarmaru",
      lokasi: "A".repeat(MAX_LOKASI_LENGTH + 1),
    });
    expect(tooLongLokasi.ok).toBe(false);

    const patchTooLongLokasi = validatePatchActivityInput({
      lokasi: "B".repeat(MAX_LOKASI_LENGTH + 1),
    });
    expect(patchTooLongLokasi.ok).toBe(false);

    const unknownCatalog = validateCreateActivityInput({
      catalogKey: "pilihan:999:999:999:999",
      tahunAjaran: 2025,
      academicTerm: "2025-ganjil",
      semesterIndex: 1,
      namaKegiatan: "Unknown",
      lokasi: "Banda Aceh",
    });
    expect(unknownCatalog.ok).toBe(false);
  });

  it("validates PDF mime type, %PDF- magic header, empty files, and 1 MB max size", () => {
    expect(
      validatePdfUploadFile({
        name: "cert.pdf",
        type: "application/pdf",
        bytes: makePdfBytes("ok"),
      }).ok
    ).toBe(true);

    expect(
      validatePdfUploadFile({
        name: "cert.pdf",
        type: "application/pdf; charset=utf-8",
        bytes: makePdfBytes("ok-charset"),
      }).ok
    ).toBe(true);

    expect(
      validatePdfUploadFile({
        name: "empty-mime.pdf",
        type: "",
        bytes: makePdfBytes("empty-mime"),
      }).ok
    ).toBe(false);

    expect(
      validatePdfUploadFile({
        name: "evil.html",
        type: "application/pdf",
        bytes: makePdfBytes("evil-html"),
      }).ok
    ).toBe(false);

    expect(
      validatePdfUploadFile({
        name: "empty.pdf",
        type: "application/pdf",
        bytes: new Uint8Array(0),
      }).ok
    ).toBe(false);

    expect(
      validatePdfUploadFile({
        name: "photo.png",
        type: "image/png",
        bytes: makePdfBytes("png-mime"),
      }).ok
    ).toBe(false);

    expect(
      validatePdfUploadFile({
        name: "fake.pdf",
        type: "application/pdf",
        bytes: new TextEncoder().encode("NOT-A-PDF-HEADER"),
      }).ok
    ).toBe(false);

    expect(
      validatePdfUploadFile({
        name: "huge.pdf",
        type: "application/pdf",
        bytes: makePdfBytes("huge", MAX_PROOF_FILE_BYTES),
      }).ok
    ).toBe(false);

    expect(
      suggestActivityNameFromFilename("C:\\docs\\Juara_1-Nasional__2025.PDF")
    ).toBe("Juara 1 Nasional 2025");
    expect(suggestActivityNameFromFilename("___---.pdf")).toBe("Draft Kegiatan");
    expect(buildProofStorageKey("u1", "p1")).toBe("proofs/u1/p1.pdf");
  });
});

describe("Activities, Uploads, Bulk-Draft, and Autocomplete API routes", () => {
  let db: ReturnType<typeof createFakeActivitiesDb>;
  let bucket: ReturnType<typeof createFakeR2Bucket>;
  let cookieHeader: string;

  beforeEach(async () => {
    db = createFakeActivitiesDb();
    bucket = createFakeR2Bucket();
    cookieHeader = await seedUserAndSession(db, "user-1", "token-user-1");

    const env = {
      DB: {} as D1Database,
      PROOFS_BUCKET: bucket,
      STORAGE_PROVIDER: "r2",
    } as CloudflareEnv;

    dbControl.getDb = async () => db;
    dbControl.getDbAndEnv = async () => ({ db, env });
  });

  it("returns 401 on all routes when unauthenticated", async () => {
    const context = { params: Promise.resolve({ id: "act-1" }) };

    const responses = await Promise.all([
      getActivities(new Request("http://localhost/api/activities")),
      postActivities(
        new Request("http://localhost/api/activities", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        })
      ),
      getActivityById(
        new Request("http://localhost/api/activities/act-1"),
        context
      ),
      patchActivityById(
        new Request("http://localhost/api/activities/act-1", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lokasi: "USK" }),
        }),
        context
      ),
      deleteActivityById(
        new Request("http://localhost/api/activities/act-1", {
          method: "DELETE",
        }),
        context
      ),
      postUploads(
        new Request("http://localhost/api/uploads", {
          method: "POST",
        })
      ),
      postBulkDraft(
        new Request("http://localhost/api/uploads/bulk-draft", {
          method: "POST",
        })
      ),
      getAutocomplete(new Request("http://localhost/api/autocomplete?q=a")),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(401);
    }

    // Invalid session cookie also returns 401
    const invalidCookieRes = await getActivities(
      new Request("http://localhost/api/activities", {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=bad-token` },
      })
    );
    expect(invalidCookieRes.status).toBe(401);
  });

  it("creates 3 drafts via bulk-draft, rejects duplicate sha256 with 409, and never leaks r2Key", async () => {
    const formData = new FormData();
    formData.append(
      "file[]",
      new File([makePdfBytes("cert-one")], "Juara_1_Gemastik.pdf", {
        type: "application/pdf",
      })
    );
    formData.append(
      "file[]",
      new File([makePdfBytes("cert-two")], "Pakarmaru-Universitas.pdf", {
        type: "application/pdf",
      })
    );
    formData.append(
      "file[]",
      new File([makePdfBytes("cert-three")], "Seminar_Nasional.pdf", {
        type: "application/pdf",
      })
    );

    const res = await postBulkDraft(
      new Request("http://localhost/api/uploads/bulk-draft", {
        method: "POST",
        headers: { Cookie: cookieHeader },
        body: formData,
      })
    );

    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      activities: Array<Record<string, unknown> & { proofs: Record<string, unknown>[] }>;
    };
    expect(body.activities).toHaveLength(3);
    expect(body.activities.map((a) => a.namaKegiatan)).toEqual([
      "Juara 1 Gemastik",
      "Pakarmaru Universitas",
      "Seminar Nasional",
    ]);
    for (const activity of body.activities) {
      expect(activity.trustStatus).toBe("draft");
      expect(activity.bobot).toBe(0);
      expect(activity.proofs).toHaveLength(1);
      expect("r2Key" in activity.proofs[0]).toBe(false);
    }
    expect(bucket._objects.size).toBe(3);

    // Duplicate sha256 rejected with 409
    const dupFormData = new FormData();
    dupFormData.append(
      "file",
      new File([makePdfBytes("cert-one")], "Copy_Gemastik.pdf", {
        type: "application/pdf",
      })
    );
    const dupRes = await postBulkDraft(
      new Request("http://localhost/api/uploads/bulk-draft", {
        method: "POST",
        headers: { Cookie: cookieHeader },
        body: dupFormData,
      })
    );
    expect(dupRes.status).toBe(409);
    expect(db._activities).toHaveLength(3);
  });

  it("completes a draft to pending with proof, rejects pending without proof, guards verified edits, and cleans up on delete", async () => {
    // 1. Create simulation activity without proofs
    const createRes = await postActivities(
      new Request("http://localhost/api/activities", {
        method: "POST",
        headers: {
          Cookie: cookieHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          catalogKey: "wajib:1",
          tahunAjaran: 2025,
          academicTerm: "2025-ganjil",
          semesterIndex: 1,
          namaKegiatan: "Pakarmaru USK 2025",
          lokasi: "Banda Aceh",
          bobot: 999,
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as {
      activity: { id: string; bobot: number; trustStatus: string };
    };
    expect(createdJson.activity.bobot).toBe(10);
    expect(createdJson.activity.trustStatus).toBe("simulation");
    const simId = createdJson.activity.id;

    // 2. Attempting to set pending without proof returns 400
    const noProofPendingRes = await patchActivityById(
      new Request(`http://localhost/api/activities/${simId}`, {
        method: "PATCH",
        headers: {
          Cookie: cookieHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ trustStatus: "pending" }),
      }),
      { params: Promise.resolve({ id: simId }) }
    );
    expect(noProofPendingRes.status).toBe(400);

    // 3. Upload 2 PDFs to that activity -> promotes simulation to pending
    const uploadForm = new FormData();
    uploadForm.append("activityEntryId", simId);
    uploadForm.append(
      "files",
      new File([makePdfBytes("sim-proof-1")], "sertifikat-1.pdf", {
        type: "application/pdf",
      })
    );
    uploadForm.append(
      "files",
      new File([makePdfBytes("sim-proof-2")], "sertifikat-2.pdf", {
        type: "application/pdf",
      })
    );

    const uploadRes = await postUploads(
      new Request("http://localhost/api/uploads", {
        method: "POST",
        headers: { Cookie: cookieHeader },
        body: uploadForm,
      })
    );
    expect(uploadRes.status).toBe(201);
    const uploadedJson = (await uploadRes.json()) as {
      activity: { trustStatus: string; proofs: Record<string, unknown>[] };
    };
    expect(uploadedJson.activity.trustStatus).toBe("pending");
    expect(uploadedJson.activity.proofs).toHaveLength(2);
    expect("r2Key" in uploadedJson.activity.proofs[0]).toBe(false);
    expect(bucket._objects.size).toBe(2);

    // 4. Create a draft with 1 proof via bulk-draft and complete it via PATCH -> pending
    const draftForm = new FormData();
    draftForm.append(
      "file",
      new File([makePdfBytes("draft-proof-1")], "Lomba_Debat.pdf", {
        type: "application/pdf",
      })
    );
    const bulkRes = await postBulkDraft(
      new Request("http://localhost/api/uploads/bulk-draft", {
        method: "POST",
        headers: { Cookie: cookieHeader },
        body: draftForm,
      })
    );
    const bulkJson = (await bulkRes.json()) as {
      activities: { id: string }[];
    };
    const draftId = bulkJson.activities[0].id;

    const draftEditRes = await patchActivityById(
      new Request(`http://localhost/api/activities/${draftId}`, {
        method: "PATCH",
        headers: {
          Cookie: cookieHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          catalogKey: "pilihan:4:9:1:237",
          tahunAjaran: 2025,
          academicTerm: "2025-genap",
          semesterIndex: 4,
          namaKegiatan: "Hibah Pengabdian USK",
          lokasi: "Banda Aceh",
        }),
      }),
      { params: Promise.resolve({ id: draftId }) }
    );
    expect(draftEditRes.status).toBe(200);
    const draftEditedJson = (await draftEditRes.json()) as {
      activity: {
        trustStatus: string;
        bobot: number;
        partisipasiId: number;
      };
    };
    expect(draftEditedJson.activity.trustStatus).toBe("draft");
    expect(draftEditedJson.activity.bobot).toBe(70);
    expect(draftEditedJson.activity.partisipasiId).toBe(237);

    const completeDraftRes = await patchActivityById(
      new Request(`http://localhost/api/activities/${draftId}`, {
        method: "PATCH",
        headers: {
          Cookie: cookieHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          catalogKey: "pilihan:4:9:1:237",
          tahunAjaran: 2025,
          academicTerm: "2025-genap",
          semesterIndex: 4,
          namaKegiatan: "Hibah Pengabdian USK",
          lokasi: "Banda Aceh",
          trustStatus: "pending",
        }),
      }),
      { params: Promise.resolve({ id: draftId }) }
    );
    expect(completeDraftRes.status).toBe(200);
    const completedJson = (await completeDraftRes.json()) as {
      activity: {
        trustStatus: string;
        bobot: number;
        partisipasiId: number;
      };
    };
    expect(completedJson.activity.trustStatus).toBe("pending");
    expect(completedJson.activity.bobot).toBe(70);
    expect(completedJson.activity.partisipasiId).toBe(237);

    // 5. Verified guard: allow sudahInputResmi only, reject other edits with 409
    const targetRow = db._activities.find((a) => a.id === draftId)!;
    targetRow.trustStatus = "verified";

    const verifiedBlocked = await patchActivityById(
      new Request(`http://localhost/api/activities/${draftId}`, {
        method: "PATCH",
        headers: {
          Cookie: cookieHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ lokasi: "Jakarta" }),
      }),
      { params: Promise.resolve({ id: draftId }) }
    );
    expect(verifiedBlocked.status).toBe(409);

    const verifiedResmiOk = await patchActivityById(
      new Request(`http://localhost/api/activities/${draftId}`, {
        method: "PATCH",
        headers: {
          Cookie: cookieHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sudahInputResmi: true }),
      }),
      { params: Promise.resolve({ id: draftId }) }
    );
    expect(verifiedResmiOk.status).toBe(200);
    const verifiedJson = (await verifiedResmiOk.json()) as {
      activity: { sudahInputResmi: boolean };
    };
    expect(verifiedJson.activity.sudahInputResmi).toBe(true);

    // Deleting verified activity is blocked with 409
    const delVerifiedRes = await deleteActivityById(
      new Request(`http://localhost/api/activities/${draftId}`, {
        method: "DELETE",
        headers: { Cookie: cookieHeader },
      }),
      { params: Promise.resolve({ id: draftId }) }
    );
    expect(delVerifiedRes.status).toBe(409);

    // Cross-user isolation: another user gets 404 on user-1's activity and can upload the same PDF sha256
    const otherCookie = await seedUserAndSession(db, "user-2", "token-user-2");
    const crossUserGet = await getActivityById(
      new Request(`http://localhost/api/activities/${simId}`, {
        headers: { Cookie: otherCookie },
      }),
      { params: Promise.resolve({ id: simId }) }
    );
    expect(crossUserGet.status).toBe(404);

    const otherBulkForm = new FormData();
    otherBulkForm.append(
      "file",
      new File([makePdfBytes("draft-proof-1")], "User2_Copy.pdf", {
        type: "application/pdf",
      })
    );
    const otherBulkRes = await postBulkDraft(
      new Request("http://localhost/api/uploads/bulk-draft", {
        method: "POST",
        headers: { Cookie: otherCookie },
        body: otherBulkForm,
      })
    );
    expect(otherBulkRes.status).toBe(201);

    // 6. Deleting non-verified activity cleans up storage objects and proof rows
    expect(bucket._objects.size).toBe(4);
    const delSimRes = await deleteActivityById(
      new Request(`http://localhost/api/activities/${simId}`, {
        method: "DELETE",
        headers: { Cookie: cookieHeader },
      }),
      { params: Promise.resolve({ id: simId }) }
    );
    expect(delSimRes.status).toBe(200);
    expect(bucket._objects.size).toBe(2);
    expect(db._proofs.filter((p) => p.activityEntryId === simId)).toHaveLength(
      0
    );

    const getDeletedRes = await getActivityById(
      new Request(`http://localhost/api/activities/${simId}`, {
        headers: { Cookie: cookieHeader },
      }),
      { params: Promise.resolve({ id: simId }) }
    );
    expect(getDeletedRes.status).toBe(404);

    // Compute sha256 helper check
    const digest = await computeSha256Hex(makePdfBytes("draft-proof-1"));
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
  });

  it("returns autocomplete suggestions ranked by frequency, excluding drafts/rejected and escaping LIKE wildcards", async () => {
    const now = new Date();
    const baseRow = {
      userId: "user-1",
      kategori: "wajib" as const,
      catalogKey: "wajib:1",
      bidangId: null,
      kegiatanId: 1,
      tingkatId: null,
      partisipasiId: null,
      tahunAjaran: 2025,
      academicTerm: "2025-ganjil",
      semesterIndex: 1,
      bobot: 10,
      sudahInputResmi: false,
      createdAt: now,
      updatedAt: now,
    };

    db._activities.push(
      {
        ...baseRow,
        id: "a1",
        namaKegiatan: "Seminar 100% Nasional",
        lokasi: "Banda Aceh",
        trustStatus: "verified",
      },
      {
        ...baseRow,
        id: "a2",
        namaKegiatan: "Seminar 100% Nasional",
        lokasi: "Banda Aceh",
        trustStatus: "pending",
      },
      {
        ...baseRow,
        id: "a3",
        namaKegiatan: "Seminar Nasional Biasa",
        lokasi: "Sabang",
        trustStatus: "simulation",
      },
      {
        ...baseRow,
        id: "a4",
        namaKegiatan: "Draft Seminar 100%",
        lokasi: "Draft City",
        trustStatus: "draft",
      },
      {
        ...baseRow,
        id: "a5",
        namaKegiatan: "Rejected Seminar 100%",
        lokasi: "Rejected City",
        trustStatus: "rejected",
      }
    );

    const res = await getAutocomplete(
      new Request(
        "http://localhost/api/autocomplete?q=100%25&field=namaKegiatan&limit=5",
        {
          headers: { Cookie: cookieHeader },
        }
      )
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      suggestions: Array<{ field: string; value: string; count: number }>;
    };
    expect(json.suggestions).toEqual([
      { field: "namaKegiatan", value: "Seminar 100% Nasional", count: 2 },
    ]);

    const lokasiRes = await getAutocomplete(
      new Request(
        "http://localhost/api/autocomplete?q=a&field=lokasi&limit=50",
        {
          headers: { Cookie: cookieHeader },
        }
      )
    );
    expect(lokasiRes.status).toBe(200);
    const lokasiJson = (await lokasiRes.json()) as {
      suggestions: Array<{ field: string; value: string; count: number }>;
    };
    expect(lokasiJson.suggestions).toEqual([
      { field: "lokasi", value: "Banda Aceh", count: 2 },
      { field: "lokasi", value: "Sabang", count: 1 },
    ]);
  });

  it("supports GET /api/activities status filter, partial draft save, and intra-batch duplicate rejection", async () => {
    const batchForm = new FormData();
    batchForm.append(
      "file[]",
      new File([makePdfBytes("same-bytes")], "First.pdf", {
        type: "application/pdf",
      })
    );
    batchForm.append(
      "file[]",
      new File([makePdfBytes("same-bytes")], "Second.pdf", {
        type: "application/pdf",
      })
    );
    const intraDupRes = await postBulkDraft(
      new Request("http://localhost/api/uploads/bulk-draft", {
        method: "POST",
        headers: { Cookie: cookieHeader },
        body: batchForm,
      })
    );
    expect(intraDupRes.status).toBe(409);

    const draftForm = new FormData();
    draftForm.append(
      "file",
      new File([makePdfBytes("partial-draft")], "Partial.pdf", {
        type: "application/pdf",
      })
    );
    const bulkRes = await postBulkDraft(
      new Request("http://localhost/api/uploads/bulk-draft", {
        method: "POST",
        headers: { Cookie: cookieHeader },
        body: draftForm,
      })
    );
    expect(bulkRes.status).toBe(201);
    const draftId = ((await bulkRes.json()) as { activities: { id: string }[] })
      .activities[0].id;

    // Partial draft save keeps draft status even with incomplete fields
    const partialPatch = await patchActivityById(
      new Request(`http://localhost/api/activities/${draftId}`, {
        method: "PATCH",
        headers: {
          Cookie: cookieHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          namaKegiatan: "Kegiatan Draft Updated",
          trustStatus: "draft",
        }),
      }),
      { params: Promise.resolve({ id: draftId }) }
    );
    expect(partialPatch.status).toBe(200);
    const partialJson = (await partialPatch.json()) as {
      activity: { trustStatus: string; namaKegiatan: string };
    };
    expect(partialJson.activity.trustStatus).toBe("draft");
    expect(partialJson.activity.namaKegiatan).toBe("Kegiatan Draft Updated");

    // Partial draft edit without trustStatus preserves draft even with incomplete fields
    const partialLokasiPatch = await patchActivityById(
      new Request(`http://localhost/api/activities/${draftId}`, {
        method: "PATCH",
        headers: {
          Cookie: cookieHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          lokasi: "USK",
        }),
      }),
      { params: Promise.resolve({ id: draftId }) }
    );
    expect(partialLokasiPatch.status).toBe(200);
    const partialLokasiJson = (await partialLokasiPatch.json()) as {
      activity: { trustStatus: string; lokasi: string };
    };
    expect(partialLokasiJson.activity.trustStatus).toBe("draft");
    expect(partialLokasiJson.activity.lokasi).toBe("USK");

    // Completing draft without required fields fails with 400
    const incompleteComplete = await patchActivityById(
      new Request(`http://localhost/api/activities/${draftId}`, {
        method: "PATCH",
        headers: {
          Cookie: cookieHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          lokasi: "USK",
          trustStatus: "pending",
        }),
      }),
      { params: Promise.resolve({ id: draftId }) }
    );
    expect(incompleteComplete.status).toBe(400);

    // Filter GET /api/activities?status=draft
    const listDraftsRes = await getActivities(
      new Request("http://localhost/api/activities?status=draft", {
        headers: { Cookie: cookieHeader },
      })
    );
    expect(listDraftsRes.status).toBe(200);
    const listJson = (await listDraftsRes.json()) as {
      activities: Array<{ id: string; proofs: Record<string, unknown>[] }>;
    };
    expect(listJson.activities).toHaveLength(1);
    expect(listJson.activities[0].id).toBe(draftId);
    expect("r2Key" in listJson.activities[0].proofs[0]).toBe(false);

    const badStatusRes = await getActivities(
      new Request("http://localhost/api/activities?status=invalid", {
        headers: { Cookie: cookieHeader },
      })
    );
    expect(badStatusRes.status).toBe(400);
  });
});
