import { CATALOG_BY_KEY, WAJIB_ITEMS } from "./catalog";
import type {
  AcademicTerm,
  CatalogKey,
  JenjangStudi,
  PredikatSkk,
  ScoredActivity,
  SkkActivityInput,
  StudentSkkSummary,
  TrustStatus,
} from "./types";

export type { AcademicTerm } from "./types";

export const MAX_ACTIVE_PENDING_LEADERBOARD_POINTS = 150;
export const REJECTION_PENALTY_THRESHOLD = 3;

const TARGET_PER_SEMESTER = 125 as const;
const TRANSCRIPT_MIN_POINTS = 100;
const OFFICIAL_CLAIM_MAX_SEMESTER_AGE = 2;
const ACADEMIC_TERM_PATTERN = /^(\d{4})-(ganjil|genap)$/;

interface PredikatThresholds {
  cukupMin: number;
  baikMin: number;
  baikMax: number;
}

const SEMESTER_THRESHOLDS: PredikatThresholds = {
  cukupMin: 100,
  baikMin: 125,
  baikMax: 200,
};

const GRADUATION_THRESHOLDS: Record<
  JenjangStudi,
  PredikatThresholds & { target: 1000 | 750 }
> = {
  S1: { cukupMin: 800, baikMin: 1000, baikMax: 1600, target: 1000 },
  D3: { cukupMin: 600, baikMin: 750, baikMax: 1200, target: 750 },
};

const WAJIB_KEYS: readonly CatalogKey[] = WAJIB_ITEMS.map((item) => item.key);

function resolvePredikat(
  points: number,
  thresholds: PredikatThresholds,
): PredikatSkk {
  if (points < thresholds.cukupMin) {
    return "Kurang";
  }
  if (points < thresholds.baikMin) {
    return "Cukup";
  }
  if (points <= thresholds.baikMax) {
    return "Baik";
  }
  return "Sangat Baik";
}

function parseAcademicTermOrdinal(term: AcademicTerm): number {
  const match = ACADEMIC_TERM_PATTERN.exec(term);
  if (!match) {
    throw new Error(`Invalid AcademicTerm: ${term}`);
  }
  const year = Number(match[1]);
  const semOffset = match[2] === "ganjil" ? 0 : 1;
  return year * 2 + semOffset;
}

/**
 * Check whether a string matches the canonical `YYYY-ganjil` / `YYYY-genap` format.
 */
export function isValidAcademicTerm(raw: string): raw is AcademicTerm {
  return ACADEMIC_TERM_PATTERN.test(raw);
}

/**
 * Compute the signed semester distance from `earlier` to `current`
 * using canonical ordering `year * 2 + (ganjil ? 0 : 1)` (`2025-ganjil` -> `2025-genap` = 1, `2026-ganjil` = 2).
 */
export function academicTermDistance(
  earlier: AcademicTerm,
  current: AcademicTerm,
): number {
  return parseAcademicTermOrdinal(current) - parseAcademicTermOrdinal(earlier);
}

export function calculateLeaderboardPoints(
  basePoints: number,
  status: TrustStatus,
): number {
  switch (status) {
    case "verified":
      return basePoints;
    case "pending":
      return Math.floor(basePoints * 0.5);
    case "draft":
    case "simulation":
    case "rejected":
      return 0;
  }
}

export function calculateSimulationPoints(
  basePoints: number,
  status: TrustStatus,
): number {
  return status === "draft" || status === "rejected" ? 0 : basePoints;
}

export function getSemesterPredikat(points: number): PredikatSkk {
  return resolvePredikat(points, SEMESTER_THRESHOLDS);
}

export function getGraduationPredikat(
  points: number,
  jenjang: JenjangStudi,
): PredikatSkk {
  return resolvePredikat(points, GRADUATION_THRESHOLDS[jenjang]);
}

export function isExpiredForOfficialClaim(
  entrySemesterIndex: number,
  currentSemesterIndex: number,
): boolean {
  return (
    currentSemesterIndex - entrySemesterIndex > OFFICIAL_CLAIM_MAX_SEMESTER_AGE
  );
}

export function summarizeStudentSkk(
  entries: readonly SkkActivityInput[],
  options: {
    jenjang: JenjangStudi;
    currentSemesterIndex: number;
    pendingBlocked?: boolean;
    rejectionCount?: number;
  },
): StudentSkkSummary {
  const isPendingBlocked =
    Boolean(options.pendingBlocked) ||
    (options.rejectionCount ?? 0) >= REJECTION_PENALTY_THRESHOLD;

  let verifiedTotal = 0;
  let rawPendingHalfTotal = 0;
  let pendingFullPotential = 0;
  let simulationTotal = 0;
  let draftCount = 0;
  let currentSemesterVerifiedTotal = 0;
  let currentSemesterRawPendingHalfTotal = 0;
  let currentSemesterSimulationTotal = 0;

  const nonRejectedWajibKeys = new Set<CatalogKey>();
  const verifiedWajibKeys = new Set<CatalogKey>();
  const expiredOfficialKeySet = new Set<CatalogKey>();
  const scoredEntries: ScoredActivity[] = [];

  for (const entry of entries) {
    const expired = isExpiredForOfficialClaim(
      entry.semesterIndex,
      options.currentSemesterIndex,
    );
    const item = CATALOG_BY_KEY.get(entry.catalogKey);
    if (!item) {
      if (entry.status === "draft") {
        draftCount += 1;
        scoredEntries.push({
          catalogKey: entry.catalogKey,
          kategori: "pilihan",
          status: "draft",
          basePoints: 0,
          leaderboardPoints: 0,
          simulationPoints: 0,
          isExpiredForOfficialClaim: expired,
        });
        continue;
      }
      throw new Error(`Unknown SKPI catalogKey: ${entry.catalogKey}`);
    }

    const basePoints = item.bobot;
    const leaderboardPoints = calculateLeaderboardPoints(
      basePoints,
      entry.status,
    );
    const simulationPoints = calculateSimulationPoints(
      basePoints,
      entry.status,
    );

    if (entry.status === "draft") {
      draftCount += 1;
      scoredEntries.push({
        catalogKey: item.key,
        kategori: item.kategori,
        status: entry.status,
        basePoints,
        leaderboardPoints,
        simulationPoints,
        isExpiredForOfficialClaim: expired,
      });
      continue;
    }

    simulationTotal += simulationPoints;

    if (entry.status === "verified") {
      verifiedTotal += basePoints;
    } else if (entry.status === "pending") {
      rawPendingHalfTotal += leaderboardPoints;
      pendingFullPotential += basePoints;
    }

    if (entry.semesterIndex === options.currentSemesterIndex) {
      currentSemesterSimulationTotal += simulationPoints;
      if (entry.status === "verified") {
        currentSemesterVerifiedTotal += basePoints;
      } else if (entry.status === "pending") {
        currentSemesterRawPendingHalfTotal += leaderboardPoints;
      }
    }

    if (item.kategori === "wajib" && entry.status !== "rejected") {
      nonRejectedWajibKeys.add(item.key);
      if (entry.status === "verified") {
        verifiedWajibKeys.add(item.key);
      }
    }

    if (expired && entry.status !== "rejected") {
      expiredOfficialKeySet.add(item.key);
    }

    scoredEntries.push({
      catalogKey: item.key,
      kategori: item.kategori,
      status: entry.status,
      basePoints,
      leaderboardPoints,
      simulationPoints,
      isExpiredForOfficialClaim: expired,
    });
  }

  const effectivePendingLeaderboardTotal = isPendingBlocked
    ? 0
    : Math.min(rawPendingHalfTotal, MAX_ACTIVE_PENDING_LEADERBOARD_POINTS);
  const pendingHalfTotal = effectivePendingLeaderboardTotal;
  const pendingPointsCapped =
    rawPendingHalfTotal - effectivePendingLeaderboardTotal;
  const leaderboardTotal = verifiedTotal + effectivePendingLeaderboardTotal;
  const currentSemesterEffectivePending = Math.min(
    currentSemesterRawPendingHalfTotal,
    effectivePendingLeaderboardTotal,
  );
  const currentSemesterLeaderboardTotal =
    currentSemesterVerifiedTotal + currentSemesterEffectivePending;

  const missingWajibKeys = WAJIB_KEYS.filter(
    (key) => !nonRejectedWajibKeys.has(key),
  );
  const missingVerifiedWajibKeys = WAJIB_KEYS.filter(
    (key) => !verifiedWajibKeys.has(key),
  );

  const graduationConfig = GRADUATION_THRESHOLDS[options.jenjang];

  return {
    jenjang: options.jenjang,
    leaderboardTotal,
    verifiedTotal,
    pendingHalfTotal,
    rawPendingHalfTotal,
    effectivePendingLeaderboardTotal,
    pendingPointsCapped,
    isPendingBlocked,
    draftCount,
    pendingFullPotential,
    simulationTotal,
    currentSemesterLeaderboardTotal,
    currentSemesterSimulationTotal,
    targetPerSemester: TARGET_PER_SEMESTER,
    targetGraduation: graduationConfig.target,
    predikatSemesterBerjalan: getSemesterPredikat(
      currentSemesterLeaderboardTotal,
    ),
    predikatLeaderboardAkhirStudi: getGraduationPredikat(
      leaderboardTotal,
      options.jenjang,
    ),
    predikatVerifiedAkhirStudi: getGraduationPredikat(
      verifiedTotal,
      options.jenjang,
    ),
    missingWajibKeys,
    missingVerifiedWajibKeys,
    canApplyTranscript:
      verifiedTotal >= TRANSCRIPT_MIN_POINTS &&
      missingVerifiedWajibKeys.length === 0,
    projectedCanApplyTranscript:
      verifiedTotal + pendingFullPotential >= TRANSCRIPT_MIN_POINTS &&
      missingWajibKeys.length === 0,
    expiredOfficialEntryKeys: [...expiredOfficialKeySet],
    scoredEntries,
  };
}
