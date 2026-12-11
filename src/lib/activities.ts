import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { AppDatabase } from "@/db";
import {
  activityEntries,
  proofFiles,
  type ActivityEntryRow,
  type ProofFileRow,
} from "@/db/schema";
import { isValidAcademicTerm } from "@/domain/skpi/calculator";
import { getCatalogItemByKey } from "@/domain/skpi/catalog";
import type {
  AcademicTerm,
  CatalogItem,
  CatalogKey,
  KategoriSkpi,
  TrustStatus,
} from "@/domain/skpi/types";
import type { ValidationResult } from "@/lib/auth";
import { assertSafeStorageKey, type StorageAdapter } from "@/lib/storage";

export const MAX_NAMA_KEGIATAN_LENGTH = 250;
export const MAX_LOKASI_LENGTH = 490;
export const MIN_TAHUN_AJARAN = 2020;
export const MAX_TAHUN_AJARAN = 2035;
export const MIN_SEMESTER_INDEX = 1;
export const MAX_SEMESTER_INDEX = 14;
export const MAX_PROOF_FILE_BYTES = 1_048_576;
export const MAX_FILES_PER_UPLOAD = 20;
export const MAX_D1_IN_ARRAY_CHUNK = 80;

const SAFE_STORAGE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

const PDF_MAGIC_BYTES = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // %PDF-
const ALLOWED_PDF_MIME_TYPES = new Set(["application/pdf", "application/x-pdf"]);
const CLIENT_ALLOWED_TRUST_STATUSES = new Set<ClientTrustStatus>([
  "draft",
  "simulation",
  "pending",
]);
const PUBLIC_AUTOCOMPLETE_STATUSES: readonly TrustStatus[] = [
  "simulation",
  "pending",
  "verified",
];

export type ClientTrustStatus = "draft" | "simulation" | "pending";

export type PublicProofFile = Pick<
  ProofFileRow,
  | "id"
  | "activityEntryId"
  | "originalFilename"
  | "mimeType"
  | "sizeBytes"
  | "sha256"
  | "createdAt"
>;

export type ActivityWithProofs = ActivityEntryRow & {
  proofs: PublicProofFile[];
};

export interface CreateActivityInput {
  catalogKey: CatalogKey;
  kategori: KategoriSkpi;
  bidangId: number | null;
  kegiatanId: number;
  tingkatId: number | null;
  partisipasiId: number | null;
  bobot: number;
  tahunAjaran: number;
  academicTerm: AcademicTerm;
  semesterIndex: number;
  namaKegiatan: string;
  lokasi: string;
  sudahInputResmi: boolean;
}

export interface PatchActivityInput {
  catalogKey?: string;
  tahunAjaran?: number;
  academicTerm?: string;
  semesterIndex?: number;
  namaKegiatan?: string;
  lokasi?: string;
  sudahInputResmi?: boolean;
  trustStatus?: ClientTrustStatus;
}

export interface RawUploadFile {
  name: string;
  type: string;
  bytes: Uint8Array;
}

export interface ValidatedPdfUploadFile {
  originalFilename: string;
  mimeType: "application/pdf";
  sizeBytes: number;
  bytes: Uint8Array;
}

export interface BulkDraftDefaults {
  tahunAjaran?: number;
  semesterIndex?: number;
}

export type AutocompleteField = "namaKegiatan" | "lokasi" | "all";

export interface AutocompleteSuggestion {
  field: "namaKegiatan" | "lokasi";
  value: string;
  count: number;
}

export type ServiceErrorStatus = 400 | 404 | 409 | 500;

export type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: ServiceErrorStatus; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isProofSha256UniqueError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current !== null && current !== undefined; depth += 1) {
    const message =
      current instanceof Error
        ? current.message
        : isRecord(current) && typeof current.message === "string"
          ? current.message
          : null;
    if (message !== null) {
      const lower = message.toLowerCase();
      if (
        lower.includes("unique") &&
        (lower.includes("proof_files") || lower.includes("sha256"))
      ) {
        return true;
      }
    }
    current = isRecord(current) ? current.cause : undefined;
  }
  return false;
}

function parseIntInRange(
  raw: unknown,
  label: string,
  min: number,
  max: number
): ValidationResult<number> {
  const parsed =
    typeof raw === "number"
      ? raw
      : typeof raw === "string" && /^\d+$/.test(raw.trim())
        ? Number(raw.trim())
        : Number.NaN;

  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    return {
      ok: false,
      error: `${label} must be an integer between ${min} and ${max}`,
    };
  }
  return { ok: true, data: parsed };
}

function validateBoundedText(
  raw: unknown,
  label: string,
  maxLength: number,
  allowEmpty: boolean
): ValidationResult<string> {
  if (typeof raw !== "string") {
    return { ok: false, error: `${label} must be a string` };
  }
  const trimmed = raw.trim();
  if (!allowEmpty && trimmed.length === 0) {
    return { ok: false, error: `${label} is required` };
  }
  if (trimmed.length > maxLength) {
    return {
      ok: false,
      error: `${label} must be at most ${maxLength} characters`,
    };
  }
  return { ok: true, data: trimmed };
}

function extractBaseFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? "";
  return base.trim();
}

function catalogColumnsFromItem(item: CatalogItem): {
  kategori: KategoriSkpi;
  catalogKey: CatalogKey;
  bidangId: number | null;
  kegiatanId: number;
  tingkatId: number | null;
  partisipasiId: number | null;
  bobot: number;
} {
  if (item.kategori === "wajib") {
    return {
      kategori: "wajib",
      catalogKey: item.key,
      bidangId: null,
      kegiatanId: item.kegiatanId,
      tingkatId: null,
      partisipasiId: null,
      bobot: item.bobot,
    };
  }
  return {
    kategori: "pilihan",
    catalogKey: item.key,
    bidangId: item.bidangId,
    kegiatanId: item.kegiatanId,
    tingkatId: item.tingkatId,
    partisipasiId: item.partisipasiId,
    bobot: item.bobot,
  };
}

export function toPublicProofFile(row: ProofFileRow): PublicProofFile {
  return {
    id: row.id,
    activityEntryId: row.activityEntryId,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    createdAt: row.createdAt,
  };
}

/**
 * Check whether the byte slice starts with the `%PDF-` signature.
 */
export function isPdfMagicHeader(bytes: Uint8Array): boolean {
  if (bytes.length < PDF_MAGIC_BYTES.length) {
    return false;
  }
  for (let i = 0; i < PDF_MAGIC_BYTES.length; i++) {
    if (bytes[i] !== PDF_MAGIC_BYTES[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Validate a single PDF upload file (size <= 1 MB, PDF MIME type, .pdf extension, and %PDF- magic header).
 */
export function validatePdfUploadFile(
  file: RawUploadFile
): ValidationResult<ValidatedPdfUploadFile> {
  if (file.bytes.byteLength === 0) {
    return { ok: false, error: "PDF file must not be empty" };
  }
  if (file.bytes.byteLength > MAX_PROOF_FILE_BYTES) {
    return {
      ok: false,
      error: "PDF file size exceeds the 1 MB maximum limit",
    };
  }

  const baseMimeType = file.type.split(";")[0].trim().toLowerCase();
  if (
    baseMimeType.length === 0 ||
    !ALLOWED_PDF_MIME_TYPES.has(baseMimeType)
  ) {
    return {
      ok: false,
      error: "Invalid file type; only PDF files (application/pdf) are allowed",
    };
  }

  const originalFilename = extractBaseFilename(file.name);
  if (originalFilename.length === 0 || !/\.pdf$/i.test(originalFilename)) {
    return {
      ok: false,
      error: "Invalid filename; a .pdf extension is required",
    };
  }

  if (!isPdfMagicHeader(file.bytes)) {
    return {
      ok: false,
      error: "Invalid PDF content; missing %PDF- file header",
    };
  }

  return {
    ok: true,
    data: {
      originalFilename,
      mimeType: "application/pdf",
      sizeBytes: file.bytes.byteLength,
      bytes: file.bytes,
    },
  };
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  const view = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < view.length; i++) {
    hex += view[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export function suggestActivityNameFromFilename(filename: string): string {
  const base = extractBaseFilename(filename).replace(/\.pdf$/i, "");
  const cleaned = base
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length === 0) {
    return "Draft Kegiatan";
  }

  return cleaned.slice(0, MAX_NAMA_KEGIATAN_LENGTH).trim() || "Draft Kegiatan";
}

export function buildProofStorageKey(userId: string, proofId: string): string {
  if (!SAFE_STORAGE_ID_REGEX.test(userId)) {
    throw new Error("Invalid userId for proof storage key");
  }
  if (!SAFE_STORAGE_ID_REGEX.test(proofId)) {
    throw new Error("Invalid proofId for proof storage key");
  }
  const key = `proofs/${userId}/${proofId}.pdf`;
  assertSafeStorageKey(key);
  return key;
}

export async function extractUploadFilesFromFormData(
  formData: FormData
): Promise<RawUploadFile[]> {
  const candidates = [
    ...formData.getAll("file"),
    ...formData.getAll("files"),
    ...formData.getAll("file[]"),
  ];
  const files: RawUploadFile[] = [];

  for (const entry of candidates) {
    if (typeof entry === "string" || typeof entry.arrayBuffer !== "function") {
      continue;
    }
    const bytes = new Uint8Array(await entry.arrayBuffer());
    const name =
      "name" in entry && typeof entry.name === "string"
        ? entry.name
        : "document.pdf";
    files.push({
      name,
      type: entry.type ?? "",
      bytes,
    });
  }

  return files;
}

export function validateCreateActivityInput(
  payload: unknown
): ValidationResult<CreateActivityInput> {
  if (!isRecord(payload)) {
    return { ok: false, error: "Invalid activity payload" };
  }

  const rawCatalogKey = validateBoundedText(
    payload.catalogKey,
    "catalogKey",
    120,
    false
  );
  if (!rawCatalogKey.ok) return rawCatalogKey;

  const catalogItem = getCatalogItemByKey(rawCatalogKey.data);
  if (!catalogItem) {
    return { ok: false, error: `Unknown catalogKey: ${rawCatalogKey.data}` };
  }

  const tahunAjaran = parseIntInRange(
    payload.tahunAjaran,
    "tahunAjaran",
    MIN_TAHUN_AJARAN,
    MAX_TAHUN_AJARAN
  );
  if (!tahunAjaran.ok) return tahunAjaran;

  const rawAcademicTerm = validateBoundedText(
    payload.academicTerm,
    "academicTerm",
    32,
    false
  );
  if (!rawAcademicTerm.ok) return rawAcademicTerm;
  if (!isValidAcademicTerm(rawAcademicTerm.data)) {
    return {
      ok: false,
      error: "academicTerm must match YYYY-ganjil or YYYY-genap",
    };
  }

  const semesterIndex = parseIntInRange(
    payload.semesterIndex,
    "semesterIndex",
    MIN_SEMESTER_INDEX,
    MAX_SEMESTER_INDEX
  );
  if (!semesterIndex.ok) return semesterIndex;

  const namaKegiatan = validateBoundedText(
    payload.namaKegiatan,
    "namaKegiatan",
    MAX_NAMA_KEGIATAN_LENGTH,
    false
  );
  if (!namaKegiatan.ok) return namaKegiatan;

  const lokasi = validateBoundedText(
    payload.lokasi,
    "lokasi",
    MAX_LOKASI_LENGTH,
    false
  );
  if (!lokasi.ok) return lokasi;

  let sudahInputResmi = false;
  if (payload.sudahInputResmi !== undefined) {
    if (typeof payload.sudahInputResmi !== "boolean") {
      return { ok: false, error: "sudahInputResmi must be a boolean" };
    }
    sudahInputResmi = payload.sudahInputResmi;
  }

  return {
    ok: true,
    data: {
      ...catalogColumnsFromItem(catalogItem),
      tahunAjaran: tahunAjaran.data,
      academicTerm: rawAcademicTerm.data,
      semesterIndex: semesterIndex.data,
      namaKegiatan: namaKegiatan.data,
      lokasi: lokasi.data,
      sudahInputResmi,
    },
  };
}

export function validatePatchActivityInput(
  payload: unknown
): ValidationResult<PatchActivityInput> {
  if (!isRecord(payload)) {
    return { ok: false, error: "Invalid activity update payload" };
  }

  const patch: PatchActivityInput = {};

  if (payload.catalogKey !== undefined) {
    const parsed = validateBoundedText(
      payload.catalogKey,
      "catalogKey",
      120,
      true
    );
    if (!parsed.ok) return parsed;
    if (parsed.data.length > 0 && !getCatalogItemByKey(parsed.data)) {
      return { ok: false, error: `Unknown catalogKey: ${parsed.data}` };
    }
    patch.catalogKey = parsed.data;
  }

  if (payload.tahunAjaran !== undefined) {
    const parsed = parseIntInRange(
      payload.tahunAjaran,
      "tahunAjaran",
      MIN_TAHUN_AJARAN,
      MAX_TAHUN_AJARAN
    );
    if (!parsed.ok) return parsed;
    patch.tahunAjaran = parsed.data;
  }

  if (payload.academicTerm !== undefined) {
    const parsed = validateBoundedText(
      payload.academicTerm,
      "academicTerm",
      32,
      true
    );
    if (!parsed.ok) return parsed;
    if (parsed.data.length > 0 && !isValidAcademicTerm(parsed.data)) {
      return {
        ok: false,
        error: "academicTerm must match YYYY-ganjil or YYYY-genap",
      };
    }
    patch.academicTerm = parsed.data;
  }

  if (payload.semesterIndex !== undefined) {
    const parsed = parseIntInRange(
      payload.semesterIndex,
      "semesterIndex",
      MIN_SEMESTER_INDEX,
      MAX_SEMESTER_INDEX
    );
    if (!parsed.ok) return parsed;
    patch.semesterIndex = parsed.data;
  }

  if (payload.namaKegiatan !== undefined) {
    const parsed = validateBoundedText(
      payload.namaKegiatan,
      "namaKegiatan",
      MAX_NAMA_KEGIATAN_LENGTH,
      true
    );
    if (!parsed.ok) return parsed;
    patch.namaKegiatan = parsed.data;
  }

  if (payload.lokasi !== undefined) {
    const parsed = validateBoundedText(
      payload.lokasi,
      "lokasi",
      MAX_LOKASI_LENGTH,
      true
    );
    if (!parsed.ok) return parsed;
    patch.lokasi = parsed.data;
  }

  if (payload.sudahInputResmi !== undefined) {
    if (typeof payload.sudahInputResmi !== "boolean") {
      return { ok: false, error: "sudahInputResmi must be a boolean" };
    }
    patch.sudahInputResmi = payload.sudahInputResmi;
  }

  if (payload.trustStatus !== undefined) {
    if (
      typeof payload.trustStatus !== "string" ||
      !CLIENT_ALLOWED_TRUST_STATUSES.has(
        payload.trustStatus as ClientTrustStatus
      )
    ) {
      return {
        ok: false,
        error: "trustStatus must be one of draft, simulation, or pending",
      };
    }
    patch.trustStatus = payload.trustStatus as ClientTrustStatus;
  }

  const hasAnyField =
    patch.catalogKey !== undefined ||
    patch.tahunAjaran !== undefined ||
    patch.academicTerm !== undefined ||
    patch.semesterIndex !== undefined ||
    patch.namaKegiatan !== undefined ||
    patch.lokasi !== undefined ||
    patch.sudahInputResmi !== undefined ||
    patch.trustStatus !== undefined;

  if (!hasAnyField) {
    return {
      ok: false,
      error: "At least one updatable activity field is required",
    };
  }

  return { ok: true, data: patch };
}

export function validateBulkDraftDefaults(
  rawTahunAjaran: unknown,
  rawSemesterIndex: unknown
): ValidationResult<Required<BulkDraftDefaults>> {
  const currentYear = Math.min(
    Math.max(new Date().getFullYear(), MIN_TAHUN_AJARAN),
    MAX_TAHUN_AJARAN
  );

  let tahunAjaran = currentYear;
  if (rawTahunAjaran !== undefined && rawTahunAjaran !== null && rawTahunAjaran !== "") {
    const parsed = parseIntInRange(
      rawTahunAjaran,
      "tahunAjaran",
      MIN_TAHUN_AJARAN,
      MAX_TAHUN_AJARAN
    );
    if (!parsed.ok) return parsed;
    tahunAjaran = parsed.data;
  }

  let semesterIndex = 1;
  if (
    rawSemesterIndex !== undefined &&
    rawSemesterIndex !== null &&
    rawSemesterIndex !== ""
  ) {
    const parsed = parseIntInRange(
      rawSemesterIndex,
      "semesterIndex",
      MIN_SEMESTER_INDEX,
      MAX_SEMESTER_INDEX
    );
    if (!parsed.ok) return parsed;
    semesterIndex = parsed.data;
  }

  return {
    ok: true,
    data: { tahunAjaran, semesterIndex },
  };
}

export function escapeSqlLike(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

async function attachProofs(
  db: AppDatabase,
  userId: string,
  entries: ActivityEntryRow[]
): Promise<ActivityWithProofs[]> {
  if (entries.length === 0) {
    return [];
  }

  const entryIds = entries.map((entry) => entry.id);
  const proofsByActivity = new Map<string, PublicProofFile[]>();

  for (let i = 0; i < entryIds.length; i += MAX_D1_IN_ARRAY_CHUNK) {
    const chunk = entryIds.slice(i, i + MAX_D1_IN_ARRAY_CHUNK);
    const proofs = await db
      .select()
      .from(proofFiles)
      .where(
        and(
          eq(proofFiles.userId, userId),
          inArray(proofFiles.activityEntryId, chunk)
        )
      )
      .orderBy(asc(proofFiles.createdAt));

    for (const proof of proofs) {
      const list = proofsByActivity.get(proof.activityEntryId) ?? [];
      list.push(toPublicProofFile(proof));
      proofsByActivity.set(proof.activityEntryId, list);
    }
  }

  return entries.map((entry) => ({
    ...entry,
    proofs: proofsByActivity.get(entry.id) ?? [],
  }));
}

export async function listUserActivities(
  db: AppDatabase,
  userId: string,
  statusFilter?: TrustStatus
): Promise<ActivityWithProofs[]> {
  const condition = statusFilter
    ? and(
        eq(activityEntries.userId, userId),
        eq(activityEntries.trustStatus, statusFilter)
      )
    : eq(activityEntries.userId, userId);

  const entries = await db
    .select()
    .from(activityEntries)
    .where(condition)
    .orderBy(desc(activityEntries.createdAt));

  return attachProofs(db, userId, entries);
}

export async function getUserActivityById(
  db: AppDatabase,
  userId: string,
  activityId: string
): Promise<ActivityWithProofs | null> {
  const rows = await db
    .select()
    .from(activityEntries)
    .where(
      and(
        eq(activityEntries.id, activityId),
        eq(activityEntries.userId, userId)
      )
    )
    .limit(1);

  const entry = rows[0];
  if (!entry) {
    return null;
  }

  const [withProofs] = await attachProofs(db, userId, [entry]);
  return withProofs ?? null;
}

export async function createActivity(
  db: AppDatabase,
  userId: string,
  input: CreateActivityInput
): Promise<ActivityWithProofs> {
  const now = new Date();
  const row: ActivityEntryRow = {
    id: crypto.randomUUID(),
    userId,
    kategori: input.kategori,
    catalogKey: input.catalogKey,
    bidangId: input.bidangId,
    kegiatanId: input.kegiatanId,
    tingkatId: input.tingkatId,
    partisipasiId: input.partisipasiId,
    tahunAjaran: input.tahunAjaran,
    academicTerm: input.academicTerm,
    semesterIndex: input.semesterIndex,
    namaKegiatan: input.namaKegiatan,
    lokasi: input.lokasi,
    bobot: input.bobot,
    trustStatus: "simulation",
    sudahInputResmi: input.sudahInputResmi,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(activityEntries).values(row);

  return {
    ...row,
    proofs: [],
  };
}

function hasVerifiedRestrictedFields(patch: PatchActivityInput): boolean {
  return (
    patch.catalogKey !== undefined ||
    patch.tahunAjaran !== undefined ||
    patch.academicTerm !== undefined ||
    patch.semesterIndex !== undefined ||
    patch.namaKegiatan !== undefined ||
    patch.lokasi !== undefined ||
    patch.trustStatus !== undefined
  );
}

function validateCompleteFields(merged: {
  catalogKey: string;
  tahunAjaran: number;
  academicTerm: string;
  semesterIndex: number;
  namaKegiatan: string;
  lokasi: string;
}): ValidationResult<{
  catalogItem: CatalogItem;
  tahunAjaran: number;
  academicTerm: AcademicTerm;
  semesterIndex: number;
  namaKegiatan: string;
  lokasi: string;
}> {
  if (merged.catalogKey.trim().length === 0) {
    return { ok: false, error: "catalogKey is required" };
  }
  const catalogItem = getCatalogItemByKey(merged.catalogKey.trim());
  if (!catalogItem) {
    return { ok: false, error: `Unknown catalogKey: ${merged.catalogKey}` };
  }

  const tahunAjaran = parseIntInRange(
    merged.tahunAjaran,
    "tahunAjaran",
    MIN_TAHUN_AJARAN,
    MAX_TAHUN_AJARAN
  );
  if (!tahunAjaran.ok) return tahunAjaran;

  const academicTerm = merged.academicTerm.trim();
  if (!isValidAcademicTerm(academicTerm)) {
    return {
      ok: false,
      error: "academicTerm must match YYYY-ganjil or YYYY-genap",
    };
  }

  const semesterIndex = parseIntInRange(
    merged.semesterIndex,
    "semesterIndex",
    MIN_SEMESTER_INDEX,
    MAX_SEMESTER_INDEX
  );
  if (!semesterIndex.ok) return semesterIndex;

  const namaKegiatan = validateBoundedText(
    merged.namaKegiatan,
    "namaKegiatan",
    MAX_NAMA_KEGIATAN_LENGTH,
    false
  );
  if (!namaKegiatan.ok) return namaKegiatan;

  const lokasi = validateBoundedText(
    merged.lokasi,
    "lokasi",
    MAX_LOKASI_LENGTH,
    false
  );
  if (!lokasi.ok) return lokasi;

  return {
    ok: true,
    data: {
      catalogItem,
      tahunAjaran: tahunAjaran.data,
      academicTerm,
      semesterIndex: semesterIndex.data,
      namaKegiatan: namaKegiatan.data,
      lokasi: lokasi.data,
    },
  };
}

export async function updateUserActivity(
  db: AppDatabase,
  userId: string,
  activityId: string,
  patch: PatchActivityInput
): Promise<ServiceResult<ActivityWithProofs>> {
  const existing = await getUserActivityById(db, userId, activityId);
  if (!existing) {
    return { ok: false, status: 404, error: "Activity not found" };
  }

  const now = new Date();

  if (existing.trustStatus === "verified") {
    if (hasVerifiedRestrictedFields(patch)) {
      return {
        ok: false,
        status: 409,
        error:
          "Verified activities cannot be edited except for sudahInputResmi",
      };
    }

    await db
      .update(activityEntries)
      .set({
        sudahInputResmi:
          patch.sudahInputResmi ?? existing.sudahInputResmi,
        updatedAt: now,
      })
      .where(
        and(
          eq(activityEntries.id, activityId),
          eq(activityEntries.userId, userId)
        )
      );

    const updated = await getUserActivityById(db, userId, activityId);
    return updated
      ? { ok: true, data: updated }
      : { ok: false, status: 404, error: "Activity not found" };
  }

  if (existing.trustStatus === "rejected" && patch.trustStatus !== undefined) {
    return {
      ok: false,
      status: 409,
      error:
        "Rejected activities cannot change status directly; upload a new proof PDF instead",
    };
  }

  const mergedTahunAjaran = patch.tahunAjaran ?? existing.tahunAjaran;
  const mergedAcademicTerm = patch.academicTerm ?? existing.academicTerm;
  const mergedSemesterIndex = patch.semesterIndex ?? existing.semesterIndex;
  const mergedNamaKegiatan = patch.namaKegiatan ?? existing.namaKegiatan;
  const mergedLokasi = patch.lokasi ?? existing.lokasi;
  const mergedCatalogKey = patch.catalogKey ?? existing.catalogKey;
  const mergedSudahInputResmi =
    patch.sudahInputResmi ?? existing.sudahInputResmi;

  if (
    existing.trustStatus === "draft" &&
    (patch.trustStatus === undefined || patch.trustStatus === "draft")
  ) {
    const updates: Partial<typeof activityEntries.$inferInsert> = {
      tahunAjaran: mergedTahunAjaran,
      academicTerm: mergedAcademicTerm,
      semesterIndex: mergedSemesterIndex,
      namaKegiatan: mergedNamaKegiatan,
      lokasi: mergedLokasi,
      sudahInputResmi: mergedSudahInputResmi,
      trustStatus: "draft",
      updatedAt: now,
    };

    if (patch.catalogKey !== undefined) {
      if (patch.catalogKey.length > 0) {
        const item = getCatalogItemByKey(patch.catalogKey);
        if (!item) {
          return {
            ok: false,
            status: 400,
            error: `Unknown catalogKey: ${patch.catalogKey}`,
          };
        }
        Object.assign(updates, catalogColumnsFromItem(item));
      } else {
        Object.assign(updates, {
          kategori: "pilihan" as const,
          catalogKey: "",
          bidangId: null,
          kegiatanId: 0,
          tingkatId: null,
          partisipasiId: null,
          bobot: 0,
        });
      }
    }

    await db
      .update(activityEntries)
      .set(updates)
      .where(
        and(
          eq(activityEntries.id, activityId),
          eq(activityEntries.userId, userId)
        )
      );

    const updated = await getUserActivityById(db, userId, activityId);
    return updated
      ? { ok: true, data: updated }
      : { ok: false, status: 404, error: "Activity not found" };
  }

  if (existing.trustStatus !== "draft" && patch.trustStatus === "draft") {
    return {
      ok: false,
      status: 400,
      error: "Non-draft activities cannot be reverted to draft",
    };
  }

  const validated = validateCompleteFields({
    catalogKey: mergedCatalogKey,
    tahunAjaran: mergedTahunAjaran,
    academicTerm: mergedAcademicTerm,
    semesterIndex: mergedSemesterIndex,
    namaKegiatan: mergedNamaKegiatan,
    lokasi: mergedLokasi,
  });
  if (!validated.ok) {
    return { ok: false, status: 400, error: validated.error };
  }

  const proofCount = existing.proofs.length;
  if (patch.trustStatus === "pending" && proofCount === 0) {
    return {
      ok: false,
      status: 400,
      error: "At least one PDF proof is required to submit as pending",
    };
  }

  const nextStatus: TrustStatus = patch.trustStatus ?? existing.trustStatus;

  await db
    .update(activityEntries)
    .set({
      ...catalogColumnsFromItem(validated.data.catalogItem),
      tahunAjaran: validated.data.tahunAjaran,
      academicTerm: validated.data.academicTerm,
      semesterIndex: validated.data.semesterIndex,
      namaKegiatan: validated.data.namaKegiatan,
      lokasi: validated.data.lokasi,
      sudahInputResmi: mergedSudahInputResmi,
      trustStatus: nextStatus,
      updatedAt: now,
    })
    .where(
      and(
        eq(activityEntries.id, activityId),
        eq(activityEntries.userId, userId)
      )
    );

  const updated = await getUserActivityById(db, userId, activityId);
  return updated
    ? { ok: true, data: updated }
    : { ok: false, status: 404, error: "Activity not found" };
}

export async function deleteUserActivity(
  db: AppDatabase,
  storage: StorageAdapter,
  userId: string,
  activityId: string
): Promise<ServiceResult<{ deletedId: string }>> {
  const rows = await db
    .select()
    .from(activityEntries)
    .where(
      and(
        eq(activityEntries.id, activityId),
        eq(activityEntries.userId, userId)
      )
    )
    .limit(1);

  const existing = rows[0];
  if (!existing) {
    return { ok: false, status: 404, error: "Activity not found" };
  }

  if (existing.trustStatus === "verified") {
    return {
      ok: false,
      status: 409,
      error: "Verified activities cannot be deleted",
    };
  }

  const proofs = await db
    .select()
    .from(proofFiles)
    .where(
      and(
        eq(proofFiles.activityEntryId, activityId),
        eq(proofFiles.userId, userId)
      )
    );

  if (proofs.length > 0) {
    const results = await Promise.allSettled(
      proofs.map((proof) => storage.delete(proof.r2Key))
    );
    const succeededProofIds: string[] = [];
    let failedCount = 0;

    results.forEach((result, index) => {
      if (result.status === "fulfilled") {
        succeededProofIds.push(proofs[index].id);
      } else {
        failedCount += 1;
      }
    });

    for (let i = 0; i < succeededProofIds.length; i += MAX_D1_IN_ARRAY_CHUNK) {
      const chunk = succeededProofIds.slice(i, i + MAX_D1_IN_ARRAY_CHUNK);
      await db
        .delete(proofFiles)
        .where(
          and(eq(proofFiles.userId, userId), inArray(proofFiles.id, chunk))
        );
    }

    if (failedCount > 0) {
      return {
        ok: false,
        status: 500,
        error: "Failed to delete proof files from storage; please retry",
      };
    }
  }

  await db
    .delete(activityEntries)
    .where(
      and(
        eq(activityEntries.id, activityId),
        eq(activityEntries.userId, userId)
      )
    );

  return { ok: true, data: { deletedId: activityId } };
}

interface PreparedPdfFile {
  validated: ValidatedPdfUploadFile;
  sha256: string;
}

async function prepareAndCheckPdfBatch(
  db: AppDatabase,
  userId: string,
  rawFiles: readonly RawUploadFile[]
): Promise<ServiceResult<PreparedPdfFile[]>> {
  if (rawFiles.length === 0) {
    return {
      ok: false,
      status: 400,
      error: "At least one PDF file is required",
    };
  }
  if (rawFiles.length > MAX_FILES_PER_UPLOAD) {
    return {
      ok: false,
      status: 400,
      error: `At most ${MAX_FILES_PER_UPLOAD} PDF files may be uploaded per request`,
    };
  }

  const prepared: PreparedPdfFile[] = [];
  const seenHashes = new Set<string>();

  for (const rawFile of rawFiles) {
    const validated = validatePdfUploadFile(rawFile);
    if (!validated.ok) {
      return { ok: false, status: 400, error: validated.error };
    }

    const sha256 = await computeSha256Hex(validated.data.bytes);
    if (seenHashes.has(sha256)) {
      return {
        ok: false,
        status: 409,
        error: `Duplicate PDF detected in upload batch (${validated.data.originalFilename})`,
      };
    }
    seenHashes.add(sha256);
    prepared.push({ validated: validated.data, sha256 });
  }

  const hashes = prepared.map((item) => item.sha256);
  const existingProofs = await db
    .select({ sha256: proofFiles.sha256 })
    .from(proofFiles)
    .where(
      and(eq(proofFiles.userId, userId), inArray(proofFiles.sha256, hashes))
    );

  if (existingProofs.length > 0) {
    return {
      ok: false,
      status: 409,
      error: "Duplicate PDF file already uploaded by this user",
    };
  }

  return { ok: true, data: prepared };
}

export async function uploadProofsToActivity(
  db: AppDatabase,
  storage: StorageAdapter,
  userId: string,
  activityId: string,
  rawFiles: readonly RawUploadFile[]
): Promise<ServiceResult<ActivityWithProofs>> {
  const existingRows = await db
    .select()
    .from(activityEntries)
    .where(
      and(
        eq(activityEntries.id, activityId),
        eq(activityEntries.userId, userId)
      )
    )
    .limit(1);

  const existing = existingRows[0];
  if (!existing) {
    return { ok: false, status: 404, error: "Activity not found" };
  }

  if (existing.trustStatus === "verified") {
    return {
      ok: false,
      status: 409,
      error: "Cannot attach proof files to a verified activity",
    };
  }

  const batch = await prepareAndCheckPdfBatch(db, userId, rawFiles);
  if (!batch.ok) {
    return batch;
  }

  const now = new Date();
  const uploadedKeys: string[] = [];
  const insertedProofIds: string[] = [];

  try {
    for (const item of batch.data) {
      const proofId = crypto.randomUUID();
      const key = buildProofStorageKey(userId, proofId);

      await storage.put({
        key,
        body: item.validated.bytes,
        contentType: item.validated.mimeType,
        customMetadata: {
          userId,
          activityEntryId: activityId,
          sha256: item.sha256,
        },
      });
      uploadedKeys.push(key);

      await db.insert(proofFiles).values({
        id: proofId,
        activityEntryId: activityId,
        userId,
        r2Key: key,
        originalFilename: item.validated.originalFilename,
        mimeType: item.validated.mimeType,
        sizeBytes: item.validated.sizeBytes,
        sha256: item.sha256,
        createdAt: now,
      });
      insertedProofIds.push(proofId);
    }

    if (
      existing.trustStatus === "simulation" ||
      existing.trustStatus === "rejected"
    ) {
      await db
        .update(activityEntries)
        .set({
          trustStatus: "pending",
          updatedAt: now,
        })
        .where(
          and(
            eq(activityEntries.id, activityId),
            eq(activityEntries.userId, userId)
          )
        );
    }
  } catch (error) {
    if (insertedProofIds.length > 0) {
      await db
        .delete(proofFiles)
        .where(
          and(
            eq(proofFiles.userId, userId),
            inArray(proofFiles.id, insertedProofIds)
          )
        )
        .catch(() => undefined);
    }
    if (uploadedKeys.length > 0) {
      await Promise.allSettled(uploadedKeys.map((k) => storage.delete(k)));
    }
    if (isProofSha256UniqueError(error)) {
      return {
        ok: false,
        status: 409,
        error: "Duplicate PDF file already uploaded by this user",
      };
    }
    throw error;
  }

  const updated = await getUserActivityById(db, userId, activityId);
  return updated
    ? { ok: true, data: updated }
    : { ok: false, status: 404, error: "Activity not found" };
}

export async function bulkUploadDrafts(
  db: AppDatabase,
  storage: StorageAdapter,
  userId: string,
  rawFiles: readonly RawUploadFile[],
  defaults?: BulkDraftDefaults
): Promise<ServiceResult<ActivityWithProofs[]>> {
  const validatedDefaults = validateBulkDraftDefaults(
    defaults?.tahunAjaran,
    defaults?.semesterIndex
  );
  if (!validatedDefaults.ok) {
    return { ok: false, status: 400, error: validatedDefaults.error };
  }

  const batch = await prepareAndCheckPdfBatch(db, userId, rawFiles);
  if (!batch.ok) {
    return batch;
  }

  const now = new Date();
  const createdActivities: ActivityWithProofs[] = [];
  const uploadedKeys: string[] = [];
  const insertedActivityIds: string[] = [];

  try {
    for (const item of batch.data) {
      const activityId = crypto.randomUUID();
      const proofId = crypto.randomUUID();
      const key = buildProofStorageKey(userId, proofId);
      const suggestedName = suggestActivityNameFromFilename(
        item.validated.originalFilename
      );

      const entryRow: ActivityEntryRow = {
        id: activityId,
        userId,
        kategori: "pilihan",
        catalogKey: "",
        bidangId: null,
        kegiatanId: 0,
        tingkatId: null,
        partisipasiId: null,
        tahunAjaran: validatedDefaults.data.tahunAjaran,
        academicTerm: "",
        semesterIndex: validatedDefaults.data.semesterIndex,
        namaKegiatan: suggestedName,
        lokasi: "",
        bobot: 0,
        trustStatus: "draft",
        sudahInputResmi: false,
        createdAt: now,
        updatedAt: now,
      };

      await db.insert(activityEntries).values(entryRow);
      insertedActivityIds.push(activityId);

      await storage.put({
        key,
        body: item.validated.bytes,
        contentType: item.validated.mimeType,
        customMetadata: {
          userId,
          activityEntryId: activityId,
          sha256: item.sha256,
        },
      });
      uploadedKeys.push(key);

      const proofRow: ProofFileRow = {
        id: proofId,
        activityEntryId: activityId,
        userId,
        r2Key: key,
        originalFilename: item.validated.originalFilename,
        mimeType: item.validated.mimeType,
        sizeBytes: item.validated.sizeBytes,
        sha256: item.sha256,
        createdAt: now,
      };

      await db.insert(proofFiles).values(proofRow);

      createdActivities.push({
        ...entryRow,
        proofs: [toPublicProofFile(proofRow)],
      });
    }
  } catch (error) {
    if (insertedActivityIds.length > 0) {
      await db
        .delete(proofFiles)
        .where(
          and(
            eq(proofFiles.userId, userId),
            inArray(proofFiles.activityEntryId, insertedActivityIds)
          )
        )
        .catch(() => undefined);
      await db
        .delete(activityEntries)
        .where(
          and(
            eq(activityEntries.userId, userId),
            inArray(activityEntries.id, insertedActivityIds)
          )
        )
        .catch(() => undefined);
    }
    if (uploadedKeys.length > 0) {
      await Promise.allSettled(uploadedKeys.map((k) => storage.delete(k)));
    }
    if (isProofSha256UniqueError(error)) {
      return {
        ok: false,
        status: 409,
        error: "Duplicate PDF file already uploaded by this user",
      };
    }
    throw error;
  }

  return { ok: true, data: createdActivities };
}

async function queryAutocompleteColumn(
  db: AppDatabase,
  targetField: "namaKegiatan" | "lokasi",
  trimmedQuery: string,
  limit: number
): Promise<AutocompleteSuggestion[]> {
  const column =
    targetField === "namaKegiatan"
      ? activityEntries.namaKegiatan
      : activityEntries.lokasi;

  const conditions = [
    inArray(activityEntries.trustStatus, PUBLIC_AUTOCOMPLETE_STATUSES),
    ne(column, ""),
  ];

  if (trimmedQuery.length > 0) {
    const pattern = `%${escapeSqlLike(trimmedQuery)}%`;
    conditions.push(sql`${column} LIKE ${pattern} ESCAPE '\\'`);
  }

  const rows = await db
    .select({
      value: column,
      count: sql<number>`count(*)`,
    })
    .from(activityEntries)
    .where(and(...conditions))
    .groupBy(column)
    .orderBy(desc(sql`count(*)`), asc(column))
    .limit(limit);

  return rows.map((row) => ({
    field: targetField,
    value: row.value,
    count: Number(row.count),
  }));
}

export async function queryAutocompleteSuggestions(
  db: AppDatabase,
  options: {
    query?: string;
    field?: AutocompleteField;
    limit?: number;
  }
): Promise<AutocompleteSuggestion[]> {
  const trimmedQuery = (options.query ?? "").trim();
  const field = options.field ?? "all";
  const rawLimit = options.limit ?? 10;
  const cappedLimit = Math.min(
    Math.max(Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 10, 1),
    20
  );

  if (field === "namaKegiatan") {
    return queryAutocompleteColumn(db, "namaKegiatan", trimmedQuery, cappedLimit);
  }

  if (field === "lokasi") {
    return queryAutocompleteColumn(db, "lokasi", trimmedQuery, cappedLimit);
  }

  const [namaMatches, lokasiMatches] = await Promise.all([
    queryAutocompleteColumn(db, "namaKegiatan", trimmedQuery, cappedLimit),
    queryAutocompleteColumn(db, "lokasi", trimmedQuery, cappedLimit),
  ]);

  return [...namaMatches, ...lokasiMatches]
    .sort((a, b) => {
      if (b.count !== a.count) {
        return b.count - a.count;
      }
      return a.value.localeCompare(b.value);
    })
    .slice(0, cappedLimit);
}
