import { CATALOG_BY_KEY, WAJIB_ITEMS } from "./catalog";
import type {
  CatalogKey,
  JenjangStudi,
  PredikatSkk,
  ScoredActivity,
  SkkActivityInput,
  StudentSkkSummary,
  TrustStatus,
} from "./types";

const TARGET_PER_SEMESTER = 125 as const;
const TRANSCRIPT_MIN_POINTS = 100;
const OFFICIAL_CLAIM_MAX_SEMESTER_AGE = 2;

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

export function calculateLeaderboardPoints(
  basePoints: number,
  status: TrustStatus,
): number {
  switch (status) {
    case "verified":
      return basePoints;
    case "pending":
      return Math.floor(basePoints * 0.5);
    case "simulation":
    case "rejected":
      return 0;
  }
}

export function calculateSimulationPoints(
  basePoints: number,
  status: TrustStatus,
): number {
  return status === "rejected" ? 0 : basePoints;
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
  return currentSemesterIndex - entrySemesterIndex > OFFICIAL_CLAIM_MAX_SEMESTER_AGE;
}

export function summarizeStudentSkk(
  entries: readonly SkkActivityInput[],
  options: { jenjang: JenjangStudi; currentSemesterIndex: number },
): StudentSkkSummary {
  let leaderboardTotal = 0;
  let verifiedTotal = 0;
  let pendingHalfTotal = 0;
  let pendingFullPotential = 0;
  let simulationTotal = 0;
  let currentSemesterLeaderboardTotal = 0;
  let currentSemesterSimulationTotal = 0;

  const nonRejectedWajibKeys = new Set<CatalogKey>();
  const verifiedWajibKeys = new Set<CatalogKey>();
  const expiredOfficialKeySet = new Set<CatalogKey>();
  const scoredEntries: ScoredActivity[] = [];

  for (const entry of entries) {
    const item = CATALOG_BY_KEY.get(entry.catalogKey);
    if (!item) {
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
    const expired = isExpiredForOfficialClaim(
      entry.semesterIndex,
      options.currentSemesterIndex,
    );

    leaderboardTotal += leaderboardPoints;
    simulationTotal += simulationPoints;

    if (entry.status === "verified") {
      verifiedTotal += basePoints;
    } else if (entry.status === "pending") {
      pendingHalfTotal += leaderboardPoints;
      pendingFullPotential += basePoints;
    }

    if (entry.semesterIndex === options.currentSemesterIndex) {
      currentSemesterLeaderboardTotal += leaderboardPoints;
      currentSemesterSimulationTotal += simulationPoints;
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
