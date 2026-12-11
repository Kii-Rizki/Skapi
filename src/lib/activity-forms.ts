import { isValidAcademicTerm } from "@/domain/skpi/calculator";
import {
  ALL_CATALOG_ITEMS,
  WAJIB_ITEMS,
  getCatalogItemByKey,
  getSignerRequirement,
  listKegiatanByBidang,
  listPartisipasiByTingkat,
  listTingkatByKegiatan,
} from "@/domain/skpi/catalog";
import type {
  AcademicTerm,
  CatalogItem,
  CatalogKey,
  KategoriSkpi,
  PilihanCatalogItem,
  SignerRequirement,
  TrustStatus,
} from "@/domain/skpi/types";
import type { ClientValidationResult } from "@/lib/auth-forms";

export const CLIENT_MAX_PROOF_FILE_BYTES = 1_048_576;
export const CLIENT_MAX_FILES_PER_UPLOAD = 20;
export const CLIENT_MAX_NAMA_KEGIATAN_LENGTH = 250;
export const CLIENT_MAX_LOKASI_LENGTH = 490;

export const OFFICIAL_TAHUN_SERTIFIKAT_OPTIONS = [
  2026, 2025, 2024, 2023, 2022, 2021, 2020,
] as const;

export const ACADEMIC_TERM_OPTIONS: ReadonlyArray<{
  value: AcademicTerm;
  label: string;
}> = [
  { value: "2026-genap", label: "2026 Genap" },
  { value: "2026-ganjil", label: "2026 Ganjil" },
  { value: "2025-genap", label: "2025 Genap" },
  { value: "2025-ganjil", label: "2025 Ganjil" },
  { value: "2024-genap", label: "2024 Genap" },
  { value: "2024-ganjil", label: "2024 Ganjil" },
  { value: "2023-genap", label: "2023 Genap" },
  { value: "2023-ganjil", label: "2023 Ganjil" },
  { value: "2022-genap", label: "2022 Genap" },
  { value: "2022-ganjil", label: "2022 Ganjil" },
];

export const DEFAULT_ACADEMIC_TERM: AcademicTerm = "2026-ganjil";

export interface ClientProofFile {
  id: string;
  activityEntryId: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  createdAt: string;
}

export interface ClientActivity {
  id: string;
  userId: string;
  kategori: KategoriSkpi;
  catalogKey: CatalogKey;
  bidangId: number | null;
  kegiatanId: number;
  tingkatId: number | null;
  partisipasiId: number | null;
  tahunAjaran: number;
  academicTerm: string;
  semesterIndex: number;
  namaKegiatan: string;
  lokasi: string;
  bobot: number;
  trustStatus: TrustStatus;
  sudahInputResmi: boolean;
  createdAt: string;
  updatedAt: string;
  proofs: ClientProofFile[];
}

export interface ClientAutocompleteSuggestion {
  field: "namaKegiatan" | "lokasi";
  value: string;
  count: number;
}

export interface RubricSelectionState {
  kategori: KategoriSkpi;
  wajibKegiatanId: number | null;
  bidangId: number | null;
  kegiatanId: number | null;
  tingkatId: number | null;
  partisipasiId: number | null;
  catalogKey: CatalogKey;
}

export interface ClientPdfCandidate {
  name: string;
  type: string;
  size: number;
}

export interface OfficialCopyColumn {
  id: string;
  label: string;
  value: string;
  copyable: boolean;
  note?: string;
}

export interface OfficialAssistantData {
  catalogItem: CatalogItem | null;
  columns: OfficialCopyColumn[];
  signer: SignerRequirement | null;
  signerFallbackNote: string | null;
}

const MIN_TAHUN_AJARAN = 2020;
const MAX_TAHUN_AJARAN = 2035;
const MIN_SEMESTER_INDEX = 1;
const MAX_SEMESTER_INDEX = 14;
const ALLOWED_PDF_MIME_TYPES = new Set(["application/pdf", "application/x-pdf"]);

const SEARCH_INDEX = ALL_CATALOG_ITEMS.map((item) => ({
  item,
  text:
    item.kategori === "wajib"
      ? `${item.kategori} ${item.kegiatan} ${item.partisipasi} ${item.key}`.toLowerCase()
      : `${item.kategori} ${item.bidang} ${item.kegiatan} ${item.tingkat} ${item.partisipasi} ${item.partisipasiId} ${item.key}`.toLowerCase(),
}));

function emptyRubricState(kategori: KategoriSkpi): RubricSelectionState {
  return {
    kategori,
    wajibKegiatanId: null,
    bidangId: null,
    kegiatanId: null,
    tingkatId: null,
    partisipasiId: null,
    catalogKey: "",
  };
}

export function createRubricStateFromKey(
  catalogKey?: string,
): RubricSelectionState {
  const trimmed = catalogKey?.trim() ?? "";
  if (trimmed.length === 0) {
    return emptyRubricState("pilihan");
  }

  const item = getCatalogItemByKey(trimmed);
  if (!item) {
    return emptyRubricState("pilihan");
  }

  if (item.kategori === "wajib") {
    return {
      kategori: "wajib",
      wajibKegiatanId: item.kegiatanId,
      bidangId: null,
      kegiatanId: null,
      tingkatId: null,
      partisipasiId: null,
      catalogKey: item.key,
    };
  }

  return {
    kategori: "pilihan",
    wajibKegiatanId: null,
    bidangId: item.bidangId,
    kegiatanId: item.kegiatanId,
    tingkatId: item.tingkatId,
    partisipasiId: item.partisipasiId,
    catalogKey: item.key,
  };
}

export function selectRubricKategori(
  state: RubricSelectionState,
  kategori: KategoriSkpi,
): RubricSelectionState {
  if (state.kategori === kategori) {
    return state;
  }
  return emptyRubricState(kategori);
}

export function selectWajibKegiatan(
  kegiatanId: number | null,
): RubricSelectionState {
  if (kegiatanId === null) {
    return emptyRubricState("wajib");
  }
  const match = WAJIB_ITEMS.find((item) => item.kegiatanId === kegiatanId);
  if (!match) {
    return emptyRubricState("wajib");
  }
  return {
    kategori: "wajib",
    wajibKegiatanId: match.kegiatanId,
    bidangId: null,
    kegiatanId: null,
    tingkatId: null,
    partisipasiId: null,
    catalogKey: match.key,
  };
}

export function selectPilihanBidang(
  bidangId: number | null,
): RubricSelectionState {
  if (bidangId === null || listKegiatanByBidang(bidangId).length === 0) {
    return emptyRubricState("pilihan");
  }
  return {
    kategori: "pilihan",
    wajibKegiatanId: null,
    bidangId,
    kegiatanId: null,
    tingkatId: null,
    partisipasiId: null,
    catalogKey: "",
  };
}

export function selectPilihanKegiatan(
  state: RubricSelectionState,
  kegiatanId: number | null,
): RubricSelectionState {
  if (state.bidangId === null || kegiatanId === null) {
    return {
      ...emptyRubricState("pilihan"),
      bidangId: state.bidangId,
    };
  }

  const validKegiatan = listKegiatanByBidang(state.bidangId).some(
    (item) => item.kegiatanId === kegiatanId,
  );
  if (!validKegiatan) {
    return {
      ...emptyRubricState("pilihan"),
      bidangId: state.bidangId,
    };
  }

  return {
    kategori: "pilihan",
    wajibKegiatanId: null,
    bidangId: state.bidangId,
    kegiatanId,
    tingkatId: null,
    partisipasiId: null,
    catalogKey: "",
  };
}

export function selectPilihanTingkat(
  state: RubricSelectionState,
  tingkatId: number | null,
): RubricSelectionState {
  if (
    state.bidangId === null ||
    state.kegiatanId === null ||
    tingkatId === null
  ) {
    return {
      ...emptyRubricState("pilihan"),
      bidangId: state.bidangId,
      kegiatanId: state.kegiatanId,
    };
  }

  const validTingkat = listTingkatByKegiatan(
    state.bidangId,
    state.kegiatanId,
  ).some((item) => item.tingkatId === tingkatId);
  if (!validTingkat) {
    return {
      ...emptyRubricState("pilihan"),
      bidangId: state.bidangId,
      kegiatanId: state.kegiatanId,
    };
  }

  return {
    kategori: "pilihan",
    wajibKegiatanId: null,
    bidangId: state.bidangId,
    kegiatanId: state.kegiatanId,
    tingkatId,
    partisipasiId: null,
    catalogKey: "",
  };
}

export function selectPilihanPartisipasi(
  state: RubricSelectionState,
  catalogKey: string,
): RubricSelectionState {
  const trimmed = catalogKey.trim();
  if (trimmed.length === 0) {
    return {
      ...emptyRubricState("pilihan"),
      bidangId: state.bidangId,
      kegiatanId: state.kegiatanId,
      tingkatId: state.tingkatId,
    };
  }

  const item = getCatalogItemByKey(trimmed);
  if (!item || item.kategori !== "pilihan") {
    return {
      ...emptyRubricState("pilihan"),
      bidangId: state.bidangId,
      kegiatanId: state.kegiatanId,
      tingkatId: state.tingkatId,
    };
  }

  return {
    kategori: "pilihan",
    wajibKegiatanId: null,
    bidangId: item.bidangId,
    kegiatanId: item.kegiatanId,
    tingkatId: item.tingkatId,
    partisipasiId: item.partisipasiId,
    catalogKey: item.key,
  };
}

export function getDuplicatePartisipasiLabels(
  items: readonly PilihanCatalogItem[],
): Set<string> {
  const counts = new Map<string, number>();
  for (const item of items) {
    counts.set(item.partisipasi, (counts.get(item.partisipasi) ?? 0) + 1);
  }
  const duplicates = new Set<string>();
  for (const [label, count] of counts.entries()) {
    if (count > 1) {
      duplicates.add(label);
    }
  }
  return duplicates;
}

export function formatPartisipasiOptionLabel(
  item: PilihanCatalogItem,
  siblings: readonly PilihanCatalogItem[],
): string {
  const duplicates = getDuplicatePartisipasiLabels(siblings);
  const baseLabel = duplicates.has(item.partisipasi)
    ? `${item.partisipasi} (ID ${item.partisipasiId})`
    : item.partisipasi;
  return `${baseLabel} - ${item.bobot} SKK`;
}

export function formatCatalogSearchLabel(item: CatalogItem): string {
  if (item.kategori === "wajib") {
    return `Wajib · ${item.kegiatan} · ${item.partisipasi} - ${item.bobot} SKK`;
  }
  const siblings = listPartisipasiByTingkat(
    item.bidangId,
    item.kegiatanId,
    item.tingkatId,
  );
  const duplicates = getDuplicatePartisipasiLabels(siblings);
  const partisipasiLabel = duplicates.has(item.partisipasi)
    ? `${item.partisipasi} (ID ${item.partisipasiId})`
    : item.partisipasi;
  return `${item.bidang} · ${item.kegiatan} · ${item.tingkat} · ${partisipasiLabel} - ${item.bobot} SKK`;
}

export function filterRubricQuickSearch(
  query: string,
  limit = 12,
): CatalogItem[] {
  if (limit <= 0) {
    return [];
  }
  const normalized = query.trim().toLowerCase();
  if (normalized.length === 0) {
    return ALL_CATALOG_ITEMS.slice(0, limit);
  }
  const tokens = normalized.split(/\s+/);
  const matches: CatalogItem[] = [];
  for (const entry of SEARCH_INDEX) {
    if (tokens.every((token) => entry.text.includes(token))) {
      matches.push(entry.item);
      if (matches.length >= limit) {
        break;
      }
    }
  }
  return matches;
}

export function formatBytesReadable(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return "0 B";
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateClientPdfFile(
  file: ClientPdfCandidate,
): ClientValidationResult {
  const displayName = file.name.trim() || "berkas";
  if (file.size <= 0) {
    return {
      ok: false,
      error: `File "${displayName}" kosong (0 byte). Unggah berkas PDF yang valid.`,
    };
  }
  if (file.size > CLIENT_MAX_PROOF_FILE_BYTES) {
    return {
      ok: false,
      error: `Ukuran file "${displayName}" (${formatBytesReadable(file.size)}) melebihi batas maksimal 1 MB.`,
    };
  }
  if (!/\.pdf$/i.test(displayName)) {
    return {
      ok: false,
      error: `File "${displayName}" harus berekstensi .pdf.`,
    };
  }
  const baseMime = file.type.split(";")[0].trim().toLowerCase();
  if (baseMime.length === 0 || !ALLOWED_PDF_MIME_TYPES.has(baseMime)) {
    return {
      ok: false,
      error: `Tipe file "${displayName}" tidak valid. Hanya berkas PDF (application/pdf) maksimal 1 MB yang diizinkan.`,
    };
  }
  return { ok: true };
}

export function validateClientPdfBatch<T extends ClientPdfCandidate>(
  files: readonly T[],
  existingCount = 0,
  maxFiles = CLIENT_MAX_FILES_PER_UPLOAD,
): { validFiles: T[]; errors: string[] } {
  const validFiles: T[] = [];
  const errors: string[] = [];

  for (const file of files) {
    if (existingCount + validFiles.length >= maxFiles) {
      const displayName = file.name.trim() || "berkas";
      errors.push(
        `Maksimal ${maxFiles} berkas PDF per unggahan; "${displayName}" tidak ditambahkan.`,
      );
      continue;
    }

    const check = validateClientPdfFile(file);
    if (!check.ok) {
      errors.push(check.error);
      continue;
    }

    validFiles.push(file);
  }

  return { validFiles, errors };
}

function parseIntField(raw: number | string): number {
  if (typeof raw === "number") {
    return raw;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return Number.NaN;
  }
  return Number(trimmed);
}

export function validateActivityFormClient(input: {
  catalogKey: string;
  tahunAjaran: number | string;
  academicTerm: string;
  semesterIndex: number | string;
  namaKegiatan: string;
  lokasi: string;
}): ClientValidationResult {
  const catalogKey = input.catalogKey.trim();
  if (catalogKey.length === 0 || !getCatalogItemByKey(catalogKey)) {
    return {
      ok: false,
      error: "Pilih klasifikasi kegiatan SKPI yang valid terlebih dahulu.",
    };
  }

  const tahun = parseIntField(input.tahunAjaran);
  if (
    !Number.isInteger(tahun) ||
    tahun < MIN_TAHUN_AJARAN ||
    tahun > MAX_TAHUN_AJARAN
  ) {
    return {
      ok: false,
      error: `Tahun sertifikat harus berupa angka antara ${MIN_TAHUN_AJARAN} hingga ${MAX_TAHUN_AJARAN}.`,
    };
  }

  if (!isValidAcademicTerm(input.academicTerm.trim())) {
    return {
      ok: false,
      error: "Pilih periode akademik yang valid (contoh: 2026-ganjil).",
    };
  }

  const semester = parseIntField(input.semesterIndex);
  if (
    !Number.isInteger(semester) ||
    semester < MIN_SEMESTER_INDEX ||
    semester > MAX_SEMESTER_INDEX
  ) {
    return {
      ok: false,
      error: `Semester ke- harus berupa angka antara ${MIN_SEMESTER_INDEX} hingga ${MAX_SEMESTER_INDEX}.`,
    };
  }

  const nama = input.namaKegiatan.trim();
  if (nama.length === 0) {
    return { ok: false, error: "Nama kegiatan wajib diisi." };
  }
  if (nama.length > CLIENT_MAX_NAMA_KEGIATAN_LENGTH) {
    return {
      ok: false,
      error: `Nama kegiatan maksimal ${CLIENT_MAX_NAMA_KEGIATAN_LENGTH} karakter.`,
    };
  }

  const lokasi = input.lokasi.trim();
  if (lokasi.length === 0) {
    return { ok: false, error: "Lokasi kegiatan wajib diisi." };
  }
  if (lokasi.length > CLIENT_MAX_LOKASI_LENGTH) {
    return {
      ok: false,
      error: `Lokasi kegiatan maksimal ${CLIENT_MAX_LOKASI_LENGTH} karakter.`,
    };
  }

  return { ok: true };
}

export function mapActivityApiError(
  status: number,
  body: { error?: string } | null,
): string {
  if (status === 401) {
    return "Sesi kamu sudah berakhir. Silakan masuk kembali.";
  }

  const raw = body?.error?.trim() ?? "";
  const lower = raw.toLowerCase();

  if (lower.includes("duplicate pdf detected in upload batch")) {
    return "Terdapat berkas PDF duplikat di dalam unggahan yang sama.";
  }
  if (lower.includes("duplicate pdf file already uploaded")) {
    return "Berkas PDF ini sudah pernah kamu unggah sebelumnya.";
  }
  if (lower.includes("exceeds the 1 mb")) {
    return "Ukuran berkas PDF melebihi batas maksimal 1 MB.";
  }
  if (lower.includes("must not be empty")) {
    return "Berkas PDF tidak boleh kosong.";
  }
  if (lower.includes("only pdf files")) {
    return "Hanya berkas berformat PDF (application/pdf) yang diizinkan.";
  }
  if (lower.includes(".pdf extension")) {
    return "Nama berkas harus berakhiran .pdf.";
  }
  if (lower.includes("missing %pdf-")) {
    return "Isi berkas tidak valid atau bukan dokumen PDF asli (%PDF-).";
  }
  if (
    lower.includes("at least one pdf file is required") ||
    lower.includes("at least one pdf proof is required")
  ) {
    return "Unggah minimal 1 berkas PDF bukti kegiatan.";
  }
  if (lower.includes("at most") && lower.includes("pdf files")) {
    return `Maksimal ${CLIENT_MAX_FILES_PER_UPLOAD} berkas PDF per unggahan.`;
  }
  if (
    lower.includes("unknown catalogkey") ||
    lower.includes("catalogkey is required")
  ) {
    return "Klasifikasi kegiatan SKPI tidak valid atau belum dipilih.";
  }
  if (lower.includes("academicterm")) {
    return "Periode akademik tidak valid. Pilih format seperti 2026-ganjil.";
  }
  if (lower.includes("tahunajaran")) {
    return `Tahun sertifikat harus antara ${MIN_TAHUN_AJARAN} hingga ${MAX_TAHUN_AJARAN}.`;
  }
  if (lower.includes("semesterindex")) {
    return `Semester harus antara ${MIN_SEMESTER_INDEX} hingga ${MAX_SEMESTER_INDEX}.`;
  }
  if (lower.includes("namakegiatan")) {
    return `Nama kegiatan wajib diisi (maksimal ${CLIENT_MAX_NAMA_KEGIATAN_LENGTH} karakter).`;
  }
  if (lower.includes("lokasi")) {
    return `Lokasi kegiatan wajib diisi (maksimal ${CLIENT_MAX_LOKASI_LENGTH} karakter).`;
  }
  if (lower.includes("verified activities cannot be edited")) {
    return "Kegiatan yang sudah terverifikasi tidak dapat diubah (kecuali status sudah disetor ke web resmi).";
  }
  if (lower.includes("verified activities cannot be deleted")) {
    return "Kegiatan yang sudah terverifikasi tidak dapat dihapus.";
  }
  if (lower.includes("rejected activities cannot change status")) {
    return "Kegiatan yang ditolak tidak dapat diubah statusnya langsung; unggah ulang berkas PDF yang sesuai.";
  }
  if (lower.includes("cannot attach proof files to a verified")) {
    return "Tidak dapat menambah berkas ke kegiatan yang sudah terverifikasi.";
  }
  if (lower.includes("activity not found")) {
    return "Data kegiatan tidak ditemukan.";
  }
  if (lower.includes("storage or database operation failed")) {
    return "Gagal memproses berkas di penyimpanan. Silakan coba lagi.";
  }

  if (status >= 500) {
    return "Terjadi gangguan pada server. Silakan coba beberapa saat lagi.";
  }

  if (raw.length > 0) {
    return raw;
  }

  return "Permintaan tidak dapat diproses. Periksa kembali data yang kamu masukkan.";
}

export function buildOfficialAssistantData(
  activity: ClientActivity,
): OfficialAssistantData {
  const catalogItem = activity.catalogKey
    ? (getCatalogItemByKey(activity.catalogKey) ?? null)
    : null;
  const hasProofs = activity.proofs.length > 0;
  const proofText = hasProofs
    ? activity.proofs.map((proof) => proof.originalFilename).join(", ")
    : "Belum ada berkas PDF";

  if (!catalogItem) {
    return {
      catalogItem: null,
      columns: [
        {
          id: "tahunAjaran",
          label: "Tahun Sertifikat",
          value: String(activity.tahunAjaran),
          copyable: true,
        },
        {
          id: "namaKegiatan",
          label: "Nama Kegiatan",
          value: activity.namaKegiatan,
          copyable: true,
        },
        {
          id: "berkas",
          label: "Berkas (Sertifikat/SK/SP)",
          value: proofText,
          copyable: hasProofs,
        },
        {
          id: "lokasi",
          label: "Lokasi Kegiatan",
          value: activity.lokasi,
          copyable: true,
        },
      ],
      signer: null,
      signerFallbackNote:
        "Klasifikasi kegiatan tidak ditemukan di katalog resmi.",
    };
  }

  if (catalogItem.kategori === "wajib") {
    const signer =
      catalogItem.kegiatanId === 2
        ? (getSignerRequirement("Fakultas") ?? null)
        : (getSignerRequirement("Universitas") ?? null);

    return {
      catalogItem,
      columns: [
        {
          id: "kategori",
          label: "Kategori SKPI",
          value: "Wajib",
          copyable: true,
        },
        {
          id: "tahunAjaran",
          label: "Tahun Sertifikat",
          value: String(activity.tahunAjaran),
          copyable: true,
        },
        {
          id: "kegiatan",
          label: "Kegiatan",
          value: catalogItem.kegiatan,
          copyable: true,
        },
        {
          id: "partisipasi",
          label: "Partisipasi",
          value: catalogItem.partisipasi,
          copyable: true,
          note: `${catalogItem.bobot} SKK`,
        },
        {
          id: "namaKegiatan",
          label: "Nama Kegiatan",
          value: activity.namaKegiatan,
          copyable: true,
          note: "Catatan referensi pribadi di Skapi",
        },
        {
          id: "berkas",
          label: "Berkas Sertifikat",
          value: proofText,
          copyable: hasProofs,
        },
        {
          id: "lokasi",
          label: "Lokasi Kegiatan",
          value: activity.lokasi,
          copyable: true,
        },
      ],
      signer,
      signerFallbackNote: null,
    };
  }

  const siblings = listPartisipasiByTingkat(
    catalogItem.bidangId,
    catalogItem.kegiatanId,
    catalogItem.tingkatId,
  );
  const duplicates = getDuplicatePartisipasiLabels(siblings);
  const partisipasiNote = duplicates.has(catalogItem.partisipasi)
    ? `${catalogItem.bobot} SKK · Master ID ${catalogItem.partisipasiId} (terdapat label ganda di portal resmi)`
    : `${catalogItem.bobot} SKK`;

  const signer = getSignerRequirement(catalogItem.tingkat) ?? null;
  const signerFallbackNote = signer
    ? null
    : `Tingkat "${catalogItem.tingkat}" tidak tercantum di Tabel 2.1 tingkat acara; gunakan bukti resmi sesuai panduan (mis. artikel/tautan jurnal terbit, sertifikat HKI, atau SK/surat tugas pembimbing).`;

  return {
    catalogItem,
    columns: [
      {
        id: "kategori",
        label: "Kategori SKPI",
        value: "Pilihan",
        copyable: true,
      },
      {
        id: "tahunAjaran",
        label: "Tahun Sertifikat",
        value: String(activity.tahunAjaran),
        copyable: true,
      },
      {
        id: "namaKegiatan",
        label: "Nama Kegiatan",
        value: activity.namaKegiatan,
        copyable: true,
      },
      {
        id: "bidang",
        label: "Kegiatan Bidang",
        value: catalogItem.bidang,
        copyable: true,
      },
      {
        id: "kegiatan",
        label: "Kegiatan",
        value: catalogItem.kegiatan,
        copyable: true,
      },
      {
        id: "tingkat",
        label: "Tingkat",
        value: catalogItem.tingkat,
        copyable: true,
      },
      {
        id: "partisipasi",
        label: "Partisipasi/Prestasi/Jabatan",
        value: catalogItem.partisipasi,
        copyable: true,
        note: partisipasiNote,
      },
      {
        id: "berkas",
        label: "Berkas (Sertifikat/SK/SP)",
        value: proofText,
        copyable: hasProofs,
      },
      {
        id: "lokasi",
        label: "Lokasi Kegiatan",
        value: activity.lokasi,
        copyable: true,
      },
    ],
    signer,
    signerFallbackNote,
  };
}

export function getTrustStatusMeta(status: TrustStatus): {
  label: string;
  badgeClass: string;
  description: string;
} {
  switch (status) {
    case "draft":
      return {
        label: "Draft",
        badgeClass: "status-badge status-badge-draft",
        description: "Belum dilengkapi dan belum dihitung ke poin SKK.",
      };
    case "simulation":
      return {
        label: "Simulasi",
        badgeClass: "status-badge status-badge-simulation",
        description: "Tanpa bukti PDF; hanya tampil di simulasi pribadi (0% Leaderboard).",
      };
    case "pending":
      return {
        label: "Menunggu Verifikasi",
        badgeClass: "status-badge status-badge-pending",
        description: "Sudah ada bukti PDF; dihitung 50% di Leaderboard.",
      };
    case "verified":
      return {
        label: "Terverifikasi",
        badgeClass: "status-badge status-badge-verified",
        description: "Disetujui admin; dihitung penuh 100%.",
      };
    case "rejected":
      return {
        label: "Ditolak",
        badgeClass: "status-badge status-badge-rejected",
        description: "Ditolak admin (0 poin); unggah ulang bukti PDF yang sesuai.",
      };
  }
}
