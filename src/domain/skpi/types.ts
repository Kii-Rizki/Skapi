export type KategoriSkpi = "wajib" | "pilihan";

export type JenjangStudi = "S1" | "D3";

export type TrustStatus =
  | "draft"
  | "simulation"
  | "pending"
  | "verified"
  | "rejected";

export type AcademicTerm = `${number}-ganjil` | `${number}-genap`;

export type PredikatSkk = "Kurang" | "Cukup" | "Baik" | "Sangat Baik";

/**
 * Canonical identifier for a catalog entry:
 * `wajib:<kegiatanId>` or `pilihan:<bidangId>:<kegiatanId>:<tingkatId>:<partisipasiId>`.
 */
export type CatalogKey = string;

export interface SignerRequirement {
  tingkatLabel: string;
  kriteria: string;
  penandatangan: string;
}

export interface WajibCatalogItem {
  key: CatalogKey;
  kategori: "wajib";
  kegiatanId: number;
  kegiatan: string;
  partisipasi: string;
  bobot: number;
  berkas: string;
}

export interface PilihanCatalogItem {
  key: CatalogKey;
  kategori: "pilihan";
  bidangId: number;
  bidang: string;
  kegiatanId: number;
  kegiatan: string;
  tingkatId: number;
  tingkat: string;
  partisipasiId: number;
  partisipasi: string;
  bobot: number;
  berkas: string;
}

export type CatalogItem = WajibCatalogItem | PilihanCatalogItem;

export interface SkkActivityInput {
  catalogKey: CatalogKey;
  status: TrustStatus;
  semesterIndex: number;
}

export interface ScoredActivity {
  catalogKey: CatalogKey;
  kategori: KategoriSkpi;
  status: TrustStatus;
  basePoints: number;
  leaderboardPoints: number;
  simulationPoints: number;
  isExpiredForOfficialClaim: boolean;
}

export interface StudentSkkSummary {
  jenjang: JenjangStudi;
  leaderboardTotal: number;
  verifiedTotal: number;
  pendingHalfTotal: number;
  rawPendingHalfTotal: number;
  effectivePendingLeaderboardTotal: number;
  pendingPointsCapped: number;
  isPendingBlocked: boolean;
  draftCount: number;
  pendingFullPotential: number;
  simulationTotal: number;
  currentSemesterLeaderboardTotal: number;
  currentSemesterSimulationTotal: number;
  targetPerSemester: 125;
  targetGraduation: 1000 | 750;
  predikatSemesterBerjalan: PredikatSkk;
  predikatLeaderboardAkhirStudi: PredikatSkk;
  predikatVerifiedAkhirStudi: PredikatSkk;
  missingWajibKeys: CatalogKey[];
  missingVerifiedWajibKeys: CatalogKey[];
  canApplyTranscript: boolean;
  projectedCanApplyTranscript: boolean;
  expiredOfficialEntryKeys: CatalogKey[];
  scoredEntries: ScoredActivity[];
}
