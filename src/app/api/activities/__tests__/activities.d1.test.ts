import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getPlatformProxy } from "wrangler";
import { createDb, type AppDatabase } from "@/db";
import {
  activityEntries,
  proofFiles,
  sessions,
  users,
  type ActivityEntryRow,
  type ProofFileRow,
} from "@/db/schema";
import {
  buildProofStorageKey,
  computeSha256Hex,
  uploadProofsToActivity,
  validatePdfUploadFile,
} from "@/lib/activities";
import { SESSION_COOKIE_NAME, hashSessionToken } from "@/lib/auth";
import { R2StorageAdapter, SupabaseStorageAdapter } from "@/lib/storage";

const dbControl = vi.hoisted(() => ({
  getDb: async (): Promise<AppDatabase> => {
    throw new Error("D1 DB not initialized");
  },
  getDbAndEnv: async (): Promise<{ db: AppDatabase; env: CloudflareEnv }> => {
    throw new Error("D1 DB/Env not initialized");
  },
}));

vi.mock("@/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/db")>();
  return {
    ...actual,
    getDb: () => dbControl.getDb(),
    getDbAndEnv: () => dbControl.getDbAndEnv(),
  };
});

import { GET as getActivities, POST as postActivities } from "../route";
import {
  DELETE as deleteActivityById,
  GET as getActivityById,
  PATCH as patchActivityById,
} from "../[id]/route";
import { POST as postUploads } from "../../uploads/route";
import { POST as postBulkDraft } from "../../uploads/bulk-draft/route";
import { GET as getAutocomplete } from "../../autocomplete/route";

function makePdfBytes(label: string, extraBytes = 0): Uint8Array<ArrayBuffer> {
  const header = new TextEncoder().encode(`%PDF-1.4\n% ${label}\n%%EOF\n`);
  const length = header.length + Math.max(0, extraBytes);
  const out = new Uint8Array(new ArrayBuffer(length));
  out.set(header, 0);
  return out;
}

function buildRawMultipartRequest(
  url: string,
  cookieHeader: string,
  parts: Array<{
    name: string;
    filename: string;
    contentTypeHeader?: string;
    bytes: Uint8Array;
  }>
): Request {
  const boundary = "----SkapiTestBoundary7MA4YWxkTrZu0gW";
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];

  for (const part of parts) {
    const headerLines = [
      `--${boundary}`,
      `Content-Disposition: form-data; name="${part.name}"; filename="${part.filename}"`,
    ];
    if (part.contentTypeHeader !== undefined) {
      headerLines.push(`Content-Type: ${part.contentTypeHeader}`);
    }
    headerLines.push("", "");
    chunks.push(encoder.encode(headerLines.join("\r\n")));
    chunks.push(part.bytes);
    chunks.push(encoder.encode("\r\n"));
  }
  chunks.push(encoder.encode(`--${boundary}--\r\n`));

  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const body = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new Request(url, {
    method: "POST",
    headers: {
      Cookie: cookieHeader,
      "Content-Type": `multipart/form-data; boundary=${boundary}`,
    },
    body,
  });
}

function wrapR2Bucket(
  realBucket: R2Bucket,
  overrides: Partial<Pick<R2Bucket, "get" | "put" | "delete">>
): R2Bucket {
  return new Proxy(realBucket, {
    get(target, prop, receiver) {
      if (prop === "get" && overrides.get) return overrides.get;
      if (prop === "put" && overrides.put) return overrides.put;
      if (prop === "delete" && overrides.delete) return overrides.delete;
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

async function clearR2Bucket(bucket: R2Bucket): Promise<void> {
  let cursor: string | undefined;
  do {
    const listed = await bucket.list({ cursor });
    if (listed.objects.length > 0) {
      await bucket.delete(listed.objects.map((obj) => obj.key));
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
}

async function seedUserAndSession(
  db: AppDatabase,
  userId = "user-1",
  token = "d1-session-token-1"
): Promise<string> {
  const now = new Date();
  const suffix = userId.replace(/\D/g, "").slice(-4).padStart(4, "0");

  await db.insert(users).values({
    id: userId,
    email: `${userId}@usk.ac.id`,
    passwordHash: "hash",
    name: `Student ${userId}`,
    npm: `230810701${suffix}`,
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

  await db.insert(sessions).values({
    id: await hashSessionToken(token),
    userId,
    expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
    createdAt: now,
  });

  return `${SESSION_COOKIE_NAME}=${token}`;
}

async function insertActivityRow(
  db: AppDatabase,
  overrides: Partial<ActivityEntryRow> & { id: string; userId: string }
): Promise<ActivityEntryRow> {
  const now = new Date();
  const row: ActivityEntryRow = {
    kategori: "wajib",
    catalogKey: "wajib:1",
    bidangId: null,
    kegiatanId: 1,
    tingkatId: null,
    partisipasiId: null,
    tahunAjaran: 2025,
    academicTerm: "2025-ganjil",
    semesterIndex: 1,
    namaKegiatan: "Pakarmaru USK",
    lokasi: "Banda Aceh",
    bobot: 10,
    trustStatus: "simulation",
    sudahInputResmi: false,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
  await db.insert(activityEntries).values(row);
  return row;
}

async function insertProofRow(
  db: AppDatabase,
  r2: R2Bucket,
  userId: string,
  activityEntryId: string,
  label: string
): Promise<ProofFileRow> {
  const now = new Date();
  const proofId = crypto.randomUUID();
  const key = `proofs/${userId}/${proofId}.pdf`;
  const bytes = makePdfBytes(label);
  const sha256 = await computeSha256Hex(bytes);

  await r2.put(key, bytes, {
    httpMetadata: { contentType: "application/pdf" },
    customMetadata: { userId, activityEntryId, sha256 },
  });

  const row: ProofFileRow = {
    id: proofId,
    activityEntryId,
    userId,
    r2Key: key,
    originalFilename: `${label}.pdf`,
    mimeType: "application/pdf",
    sizeBytes: bytes.byteLength,
    sha256,
    createdAt: now,
  };
  await db.insert(proofFiles).values(row);
  return row;
}

describe("PR-4 real Wrangler D1 & R2 regression suite", () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<CloudflareEnv>>>;
  let d1: D1Database;
  let r2: R2Bucket;
  let baseEnv: CloudflareEnv;
  let db: AppDatabase;
  let cookieHeader: string;

  beforeAll(async () => {
    proxy = await getPlatformProxy<CloudflareEnv>({ persist: false });
    d1 = proxy.env.DB;
    r2 = proxy.env.PROOFS_BUCKET;
    baseEnv = proxy.env;
    db = createDb(d1);

    const drizzleDir = path.resolve(process.cwd(), "drizzle");
    const migrationFiles = fs
      .readdirSync(drizzleDir)
      .filter((file) => file.endsWith(".sql"))
      .sort((a, b) => a.localeCompare(b));

    for (const file of migrationFiles) {
      const sqlContent = fs.readFileSync(path.join(drizzleDir, file), "utf8");
      const statements = sqlContent
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      for (const stmt of statements) {
        await d1.prepare(stmt).run();
      }
    }
  }, 30000);

  afterAll(async () => {
    await proxy?.dispose();
  });

  beforeEach(async () => {
    await d1
      .prepare("DROP TRIGGER IF EXISTS fail_activity_status_update")
      .run();

    for (const table of [
      "moderation_logs",
      "entry_reports",
      "proof_files",
      "activity_entries",
      "password_reset_tokens",
      "sessions",
      "users",
    ]) {
      await d1.prepare(`DELETE FROM ${table}`).run();
    }

    await clearR2Bucket(r2);

    dbControl.getDb = async () => db;
    dbControl.getDbAndEnv = async () => ({ db, env: baseEnv });

    cookieHeader = await seedUserAndSession(db, "user-1", "token-user-1");
  });

  it("1. GET /api/activities succeeds (200) when a student has 120 activities with proofs and returns all 120", async () => {
    const baseTime = Date.now() - 200_000;
    const expectedProofActivityIds = new Set<string>();

    for (let i = 0; i < 120; i++) {
      const id = `act-120-${String(i).padStart(3, "0")}`;
      const ts = new Date(baseTime + i * 1000);
      await insertActivityRow(db, {
        id,
        userId: "user-1",
        namaKegiatan: `Kegiatan ${i}`,
        createdAt: ts,
        updatedAt: ts,
      });

      if (i < 5) {
        expectedProofActivityIds.add(id);
        await insertProofRow(db, r2, "user-1", id, `proof-120-${i}`);
      }
    }

    const res = await getActivities(
      new Request("http://localhost/api/activities", {
        headers: { Cookie: cookieHeader },
      })
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      activities: Array<{ id: string; proofs: Array<{ id: string }> }>;
    };
    expect(body.activities).toHaveLength(120);
    for (const act of body.activities) {
      if (expectedProofActivityIds.has(act.id)) {
        expect(act.proofs).toHaveLength(1);
      } else {
        expect(act.proofs).toHaveLength(0);
      }
    }
  });

  it("2. concurrent bulk-draft uploads with identical PDF bytes return [201, 409] and leave 1 proof row and 1 R2 object", async () => {
    const sharedBytes = makePdfBytes("concurrent-identical-pdf");

    const buildReq = (filename: string) => {
      const fd = new FormData();
      fd.append(
        "file",
        new File([sharedBytes], filename, { type: "application/pdf" })
      );
      return new Request("http://localhost/api/uploads/bulk-draft", {
        method: "POST",
        headers: { Cookie: cookieHeader },
        body: fd,
      });
    };

    const [res1, res2] = await Promise.all([
      postBulkDraft(buildReq("concurrent-1.pdf")),
      postBulkDraft(buildReq("concurrent-2.pdf")),
    ]);

    const sortedStatuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(sortedStatuses).toEqual([201, 409]);

    const proofRows = await db
      .select()
      .from(proofFiles)
      .where(eq(proofFiles.userId, "user-1"));
    expect(proofRows).toHaveLength(1);

    const listed = await r2.list();
    expect(listed.objects).toHaveLength(1);
  });

  it("3. PATCH /api/activities/[id] with { trustStatus: 'pending' } on an admin-rejected activity returns 409 and keeps rejected", async () => {
    await insertActivityRow(db, {
      id: "act-rejected",
      userId: "user-1",
      trustStatus: "rejected",
      namaKegiatan: "Rejected Activity",
    });
    await insertProofRow(db, r2, "user-1", "act-rejected", "rejected-proof");

    const res = await patchActivityById(
      new Request("http://localhost/api/activities/act-rejected", {
        method: "PATCH",
        headers: {
          Cookie: cookieHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ trustStatus: "pending" }),
      }),
      { params: Promise.resolve({ id: "act-rejected" }) }
    );

    expect(res.status).toBe(409);

    const getRes = await getActivityById(
      new Request("http://localhost/api/activities/act-rejected", {
        headers: { Cookie: cookieHeader },
      }),
      { params: Promise.resolve({ id: "act-rejected" }) }
    );
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as {
      activity: { trustStatus: string };
    };
    expect(getBody.activity.trustStatus).toBe("rejected");
  });

  it("4. PATCH /api/activities/[id] editing namaKegiatan on a complete draft without trustStatus returns 200 and preserves draft", async () => {
    await insertActivityRow(db, {
      id: "draft-no-proof",
      userId: "user-1",
      trustStatus: "draft",
      namaKegiatan: "Draft Complete No Proof",
    });

    await insertActivityRow(db, {
      id: "draft-with-proof",
      userId: "user-1",
      trustStatus: "draft",
      namaKegiatan: "Draft Complete With Proof",
    });
    await insertProofRow(db, r2, "user-1", "draft-with-proof", "draft-proof");

    for (const id of ["draft-no-proof", "draft-with-proof"]) {
      const res = await patchActivityById(
        new Request(`http://localhost/api/activities/${id}`, {
          method: "PATCH",
          headers: {
            Cookie: cookieHeader,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ namaKegiatan: "Draft Edited" }),
        }),
        { params: Promise.resolve({ id }) }
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        activity: { namaKegiatan: string; trustStatus: string };
      };
      expect(body.activity.namaKegiatan).toBe("Draft Edited");
      expect(body.activity.trustStatus).toBe("draft");
    }
  });

  it("5. validatePdfUploadFile accepts 'application/pdf; charset=utf-8' with .pdf and bulk-draft rejects empty Content-Type or non-.pdf filename (evil.html) with 400", async () => {
    const validCharset = validatePdfUploadFile({
      name: "cert.pdf",
      type: "application/pdf; charset=utf-8",
      bytes: makePdfBytes("charset-utf8"),
    });
    expect(validCharset.ok).toBe(true);

    const emptyCtReq = buildRawMultipartRequest(
      "http://localhost/api/uploads/bulk-draft",
      cookieHeader,
      [
        {
          name: "file",
          filename: "empty-ct.pdf",
          contentTypeHeader: "",
          bytes: makePdfBytes("empty-content-type"),
        },
      ]
    );
    const emptyCtRes = await postBulkDraft(emptyCtReq);
    expect(emptyCtRes.status).toBe(400);

    const evilForm = new FormData();
    evilForm.append(
      "file",
      new File([makePdfBytes("evil-html")], "evil.html", {
        type: "application/pdf",
      })
    );
    const evilRes = await postBulkDraft(
      new Request("http://localhost/api/uploads/bulk-draft", {
        method: "POST",
        headers: { Cookie: cookieHeader },
        body: evilForm,
      })
    );
    expect(evilRes.status).toBe(400);
  });

  it("6. DELETE /api/activities/[id] returns 500 when storage.delete fails and preserves activity_entries and proof_files rows", async () => {
    await insertActivityRow(db, {
      id: "act-del-fail",
      userId: "user-1",
      trustStatus: "pending",
    });
    await insertProofRow(db, r2, "user-1", "act-del-fail", "del-fail-proof");

    const failingBucket = wrapR2Bucket(r2, {
      delete: async () => {
        throw new Error("Simulated R2 delete failure");
      },
    });
    dbControl.getDbAndEnv = async () => ({
      db,
      env: { ...baseEnv, PROOFS_BUCKET: failingBucket },
    });

    const res = await deleteActivityById(
      new Request("http://localhost/api/activities/act-del-fail", {
        method: "DELETE",
        headers: { Cookie: cookieHeader },
      }),
      { params: Promise.resolve({ id: "act-del-fail" }) }
    );

    expect(res.status).toBe(500);

    const remainingActivities = await db
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.id, "act-del-fail"));
    expect(remainingActivities).toHaveLength(1);

    const remainingProofs = await db
      .select()
      .from(proofFiles)
      .where(eq(proofFiles.activityEntryId, "act-del-fail"));
    expect(remainingProofs).toHaveLength(1);

    const listed = await r2.list();
    expect(listed.objects).toHaveLength(1);
  });

  it("7. uploadProofsToActivity rolls back inserted proof_files rows and R2 objects (0 left) if post-upload activity_entries status update throws", async () => {
    await insertActivityRow(db, {
      id: "act-status-fail",
      userId: "user-1",
      trustStatus: "simulation",
    });

    await d1
      .prepare(
        `CREATE TRIGGER fail_activity_status_update
         BEFORE UPDATE ON activity_entries
         FOR EACH ROW
         WHEN NEW.id = 'act-status-fail'
         BEGIN
           SELECT RAISE(ABORT, 'simulated post-upload status update failure');
         END;`
      )
      .run();

    const storage = new R2StorageAdapter(r2);
    await expect(
      uploadProofsToActivity(db, storage, "user-1", "act-status-fail", [
        {
          name: "rollback-proof.pdf",
          type: "application/pdf",
          bytes: makePdfBytes("rollback-status-update"),
        },
      ])
    ).rejects.toThrow();

    const remainingProofs = await db
      .select()
      .from(proofFiles)
      .where(eq(proofFiles.activityEntryId, "act-status-fail"));
    expect(remainingProofs).toHaveLength(0);

    const listed = await r2.list();
    expect(listed.objects).toHaveLength(0);
  });

  it("8. rejects path traversal in buildProofStorageKey, SupabaseStorageAdapter.get, and R2StorageAdapter.get without calling underlying storage", async () => {
    expect(() => buildProofStorageKey("../other", "p1")).toThrow();

    const fetchSpy = vi.fn<typeof fetch>(async () => {
      return new Response("secret", { status: 200 });
    });
    const supabaseAdapter = new SupabaseStorageAdapter({
      url: "https://proj.supabase.co",
      serviceRoleKey: "service-role-key",
      bucket: "skapi-proofs",
      fetchFn: fetchSpy,
    });
    await expect(
      supabaseAdapter.get("../other-bucket/secret.pdf")
    ).rejects.toThrow();
    expect(fetchSpy).not.toHaveBeenCalled();

    const getSpy = vi.fn(r2.get.bind(r2));
    const spiedBucket = wrapR2Bucket(r2, { get: getSpy });
    const r2Adapter = new R2StorageAdapter(spiedBucket);
    await expect(r2Adapter.get("proofs/../secret.pdf")).rejects.toThrow();
    expect(getSpy).not.toHaveBeenCalled();
  });

  it("9. POST /api/uploads and POST /api/uploads/bulk-draft return HTTP 500 JSON { error } on mid-batch storage failure and roll back file 1", async () => {
    await insertActivityRow(db, {
      id: "act-mid-batch",
      userId: "user-1",
      trustStatus: "simulation",
    });

    const createFailOnSecondPutBucket = () => {
      let putCount = 0;
      return wrapR2Bucket(r2, {
        put: async (key, value, options) => {
          putCount += 1;
          if (putCount === 2) {
            throw new Error("Simulated mid-batch R2 put failure");
          }
          return r2.put(key, value, options);
        },
      });
    };

    dbControl.getDbAndEnv = async () => ({
      db,
      env: { ...baseEnv, PROOFS_BUCKET: createFailOnSecondPutBucket() },
    });

    const uploadForm = new FormData();
    uploadForm.append("activityEntryId", "act-mid-batch");
    uploadForm.append(
      "files",
      new File([makePdfBytes("upload-file-1")], "file1.pdf", {
        type: "application/pdf",
      })
    );
    uploadForm.append(
      "files",
      new File([makePdfBytes("upload-file-2")], "file2.pdf", {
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
    expect(uploadRes.status).toBe(500);
    const uploadJson = (await uploadRes.json()) as { error?: unknown };
    expect(typeof uploadJson.error).toBe("string");

    expect(
      await db
        .select()
        .from(proofFiles)
        .where(eq(proofFiles.activityEntryId, "act-mid-batch"))
    ).toHaveLength(0);
    expect((await r2.list()).objects).toHaveLength(0);

    dbControl.getDbAndEnv = async () => ({
      db,
      env: { ...baseEnv, PROOFS_BUCKET: createFailOnSecondPutBucket() },
    });

    const bulkForm = new FormData();
    bulkForm.append(
      "files",
      new File([makePdfBytes("bulk-file-1")], "bulk1.pdf", {
        type: "application/pdf",
      })
    );
    bulkForm.append(
      "files",
      new File([makePdfBytes("bulk-file-2")], "bulk2.pdf", {
        type: "application/pdf",
      })
    );

    const bulkRes = await postBulkDraft(
      new Request("http://localhost/api/uploads/bulk-draft", {
        method: "POST",
        headers: { Cookie: cookieHeader },
        body: bulkForm,
      })
    );
    expect(bulkRes.status).toBe(500);
    const bulkJson = (await bulkRes.json()) as { error?: unknown };
    expect(typeof bulkJson.error).toBe("string");

    expect(
      await db
        .select()
        .from(proofFiles)
        .where(eq(proofFiles.userId, "user-1"))
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(activityEntries)
        .where(eq(activityEntries.userId, "user-1"))
    ).toHaveLength(1);
    expect((await r2.list()).objects).toHaveLength(0);
  });

  it("10. Baseline passing check: GET /api/autocomplete against real D1 escapes %, _, \\ and excludes draft and rejected", async () => {
    const entries: Array<
      Partial<ActivityEntryRow> & { id: string; userId: string }
    > = [
      {
        id: "ac-pct-match",
        userId: "user-1",
        namaKegiatan: "Seminar 100% Nasional",
        lokasi: "Aula 50%",
        trustStatus: "verified",
      },
      {
        id: "ac-pct-decoy",
        userId: "user-1",
        namaKegiatan: "Seminar 1000 Nasional",
        lokasi: "Aula 500",
        trustStatus: "verified",
      },
      {
        id: "ac-underscore-match",
        userId: "user-1",
        namaKegiatan: "Lomba_Python_USK",
        lokasi: "Gedung_A",
        trustStatus: "pending",
      },
      {
        id: "ac-underscore-decoy",
        userId: "user-1",
        namaKegiatan: "Lomba Python USK",
        lokasi: "Gedung A",
        trustStatus: "simulation",
      },
      {
        id: "ac-backslash-match",
        userId: "user-1",
        namaKegiatan: "Pelatihan C:\\Tools",
        lokasi: "Lab\\Komputer",
        trustStatus: "verified",
      },
      {
        id: "ac-draft-excluded",
        userId: "user-1",
        namaKegiatan: "Draft 100% _ \\ Rahasia",
        lokasi: "Draft_100%\\Loc",
        trustStatus: "draft",
      },
      {
        id: "ac-rejected-excluded",
        userId: "user-1",
        namaKegiatan: "Rejected 100% _ \\ Rahasia",
        lokasi: "Rejected_100%\\Loc",
        trustStatus: "rejected",
      },
    ];

    for (const entry of entries) {
      await insertActivityRow(db, entry);
    }

    const pctRes = await getAutocomplete(
      new Request(
        "http://localhost/api/autocomplete?q=100%25&field=namaKegiatan",
        { headers: { Cookie: cookieHeader } }
      )
    );
    expect(pctRes.status).toBe(200);
    const pctJson = (await pctRes.json()) as {
      suggestions: Array<{ field: string; value: string; count: number }>;
    };
    expect(pctJson.suggestions).toEqual([
      { field: "namaKegiatan", value: "Seminar 100% Nasional", count: 1 },
    ]);

    const underscoreRes = await getAutocomplete(
      new Request(
        "http://localhost/api/autocomplete?q=_Python_&field=namaKegiatan",
        { headers: { Cookie: cookieHeader } }
      )
    );
    expect(underscoreRes.status).toBe(200);
    const underscoreJson = (await underscoreRes.json()) as {
      suggestions: Array<{ field: string; value: string; count: number }>;
    };
    expect(underscoreJson.suggestions).toEqual([
      { field: "namaKegiatan", value: "Lomba_Python_USK", count: 1 },
    ]);

    const backslashRes = await getAutocomplete(
      new Request(
        "http://localhost/api/autocomplete?q=%5C&field=namaKegiatan",
        { headers: { Cookie: cookieHeader } }
      )
    );
    expect(backslashRes.status).toBe(200);
    const backslashJson = (await backslashRes.json()) as {
      suggestions: Array<{ field: string; value: string; count: number }>;
    };
    expect(backslashJson.suggestions).toEqual([
      { field: "namaKegiatan", value: "Pelatihan C:\\Tools", count: 1 },
    ]);

    const allRes = await getAutocomplete(
      new Request("http://localhost/api/autocomplete?q=&field=all&limit=20", {
        headers: { Cookie: cookieHeader },
      })
    );
    expect(allRes.status).toBe(200);
    const allJson = (await allRes.json()) as {
      suggestions: Array<{ value: string }>;
    };
    const values = allJson.suggestions.map((s) => s.value);
    expect(values).not.toContain("Draft 100% _ \\ Rahasia");
    expect(values).not.toContain("Rejected 100% _ \\ Rahasia");
    expect(values).not.toContain("Draft_100%\\Loc");
    expect(values).not.toContain("Rejected_100%\\Loc");
  });
});
