import { describe, expect, it } from "vitest";
import {
  ALL_CATALOG_ITEMS,
  CATALOG_BY_KEY,
  PILIHAN_ITEMS,
  TABLE_2_1_SIGNER_REQUIREMENTS,
  WAJIB_ITEMS,
  buildPilihanKey,
  buildWajibKey,
  getCatalogItemByKey,
  getSignerRequirement,
  listBidang,
  listKegiatanByBidang,
  listPartisipasiByTingkat,
  listTingkatByKegiatan,
  searchCatalog,
} from "../catalog";
import {
  MAX_ACTIVE_PENDING_LEADERBOARD_POINTS,
  REJECTION_PENALTY_THRESHOLD,
  academicTermDistance,
  calculateLeaderboardPoints,
  calculateSimulationPoints,
  getGraduationPredikat,
  getSemesterPredikat,
  isExpiredForOfficialClaim,
  isValidAcademicTerm,
  summarizeStudentSkk,
} from "../calculator";
import {
  PRODI_BY_CODE,
  USK_FACULTIES,
  USK_PRODI_LIST,
  getProdiByCode,
  listProdiByFaculty,
  searchProdi,
} from "../prodi";
import type { SkkActivityInput } from "../types";

describe("SKPI catalog", () => {
  it("loads exact 310 official paths (3 Wajib + 307 Pilihan) with positive weights", () => {
    expect(WAJIB_ITEMS).toHaveLength(3);
    expect(PILIHAN_ITEMS).toHaveLength(307);
    expect(ALL_CATALOG_ITEMS).toHaveLength(310);
    expect(CATALOG_BY_KEY.size).toBe(310);

    for (const item of ALL_CATALOG_ITEMS) {
      expect(item.bobot).toBeGreaterThan(0);
      expect(getCatalogItemByKey(item.key)).toEqual(item);
    }

    expect(getCatalogItemByKey("wajib:999")).toBeUndefined();
  });

  it("preserves both Ketua rows (237 and 252) in Bidang 4, Kegiatan 9, Tingkat 1", () => {
    const key237 = buildPilihanKey(4, 9, 1, 237);
    const key252 = buildPilihanKey(4, 9, 1, 252);

    expect(key237).toBe("pilihan:4:9:1:237");
    expect(key252).toBe("pilihan:4:9:1:252");
    expect(key237).not.toBe(key252);

    const rows = listPartisipasiByTingkat(4, 9, 1);
    const ketuaRows = rows.filter((row) => row.partisipasi === "Ketua");

    expect(ketuaRows).toHaveLength(2);
    expect(ketuaRows.map((row) => row.partisipasiId)).toEqual([237, 252]);
    expect(ketuaRows.every((row) => row.bobot === 70)).toBe(true);
    expect(getCatalogItemByKey(key237)?.bobot).toBe(70);
    expect(getCatalogItemByKey(key252)?.bobot).toBe(70);
  });

  it("exposes official dropdown hierarchy and search", () => {
    const bidang = listBidang();
    expect(bidang).toHaveLength(8);

    const kegiatanBidang1 = listKegiatanByBidang(1);
    expect(kegiatanBidang1).toHaveLength(2);

    const tingkat = listTingkatByKegiatan(1, 1);
    expect(tingkat).toHaveLength(7);

    const pakarmaru = searchCatalog("pakarmaru");
    expect(pakarmaru).toHaveLength(2);

    const multiToken = searchCatalog("juara 1 nasional", 50);
    expect(multiToken.length).toBeGreaterThan(0);
    expect(
      multiToken.every(
        (item) =>
          item.kategori === "pilihan" &&
          item.tingkat.toLowerCase().includes("nasional") &&
          item.partisipasi.toLowerCase().includes("juara 1"),
      ),
    ).toBe(true);

    expect(searchCatalog("", 5)).toHaveLength(5);
    expect(searchCatalog("ketua", 0)).toEqual([]);
  });

  it("maps Table 2.1 signer requirements and common catalog tingkat labels", () => {
    expect(TABLE_2_1_SIGNER_REQUIREMENTS).toHaveLength(7);

    expect(getSignerRequirement("Internasional")?.penandatangan).toContain(
      "Lembaga Internasional",
    );
    expect(getSignerRequirement("Regional")?.penandatangan).toContain(
      "Lembaga Regional",
    );
    expect(getSignerRequirement("Nasional")?.penandatangan).toContain(
      "Lembaga Nasional",
    );
    expect(getSignerRequirement("Daerah")?.penandatangan).toContain(
      "Lembaga Daerah",
    );
    expect(getSignerRequirement("Provinsi/Wilayah")?.tingkatLabel).toBe(
      "Daerah",
    );
    expect(getSignerRequirement("Daerah/Wilayah")?.tingkatLabel).toBe("Daerah");
    expect(
      getSignerRequirement("Kabupaten/Kota/Universitas")?.tingkatLabel,
    ).toBe("Universitas");
    expect(getSignerRequirement("Fakultas/Prodi/Jurusan")?.tingkatLabel).toBe(
      "Fakultas",
    );
    expect(getSignerRequirement("Prodi/ Jurusan")?.tingkatLabel).toBe(
      "Prodi/Jurusan",
    );
    expect(getSignerRequirement("Lainnya")).toBeUndefined();
  });
});

describe("SKK calculation engine", () => {
  it("computes leaderboard and simulation points across all 4 trust statuses", () => {
    const oddWeights = [
      [25, 12],
      [15, 7],
      [7, 3],
      [5, 2],
      [3, 1],
      [1, 0],
    ] as const;
    for (const [weight, expectedHalf] of oddWeights) {
      expect(calculateLeaderboardPoints(weight, "pending")).toBe(expectedHalf);
      expect(calculateLeaderboardPoints(weight, "verified")).toBe(weight);
      expect(calculateLeaderboardPoints(weight, "simulation")).toBe(0);
      expect(calculateLeaderboardPoints(weight, "rejected")).toBe(0);

      expect(calculateSimulationPoints(weight, "verified")).toBe(weight);
      expect(calculateSimulationPoints(weight, "pending")).toBe(weight);
      expect(calculateSimulationPoints(weight, "simulation")).toBe(weight);
      expect(calculateSimulationPoints(weight, "rejected")).toBe(0);
    }

    expect(calculateLeaderboardPoints(120, "pending")).toBe(60);
    expect(calculateLeaderboardPoints(70, "pending")).toBe(35);
  });

  it("resolves semester, S1, and D3 predikat boundary values", () => {
    expect(getSemesterPredikat(99)).toBe("Kurang");
    expect(getSemesterPredikat(100)).toBe("Cukup");
    expect(getSemesterPredikat(124)).toBe("Cukup");
    expect(getSemesterPredikat(125)).toBe("Baik");
    expect(getSemesterPredikat(200)).toBe("Baik");
    expect(getSemesterPredikat(201)).toBe("Sangat Baik");

    expect(getGraduationPredikat(799, "S1")).toBe("Kurang");
    expect(getGraduationPredikat(800, "S1")).toBe("Cukup");
    expect(getGraduationPredikat(999, "S1")).toBe("Cukup");
    expect(getGraduationPredikat(1000, "S1")).toBe("Baik");
    expect(getGraduationPredikat(1600, "S1")).toBe("Baik");
    expect(getGraduationPredikat(1601, "S1")).toBe("Sangat Baik");

    expect(getGraduationPredikat(599, "D3")).toBe("Kurang");
    expect(getGraduationPredikat(600, "D3")).toBe("Cukup");
    expect(getGraduationPredikat(749, "D3")).toBe("Cukup");
    expect(getGraduationPredikat(750, "D3")).toBe("Baik");
    expect(getGraduationPredikat(1200, "D3")).toBe("Baik");
    expect(getGraduationPredikat(1201, "D3")).toBe("Sangat Baik");
  });

  it("enforces 3 wajib activities, transcript eligibility, and 2-semester expiry", () => {
    expect(isExpiredForOfficialClaim(3, 5)).toBe(false); // diff = 2
    expect(isExpiredForOfficialClaim(2, 5)).toBe(true); // diff = 3

    const ketua237 = buildPilihanKey(4, 9, 1, 237); // bobot 70
    const odd25 = "pilihan:1:1:2:24"; // Anggota Pengurus Nasional bobot 25
    const ketuaInt = "pilihan:1:1:1:1"; // Ketua Internasional bobot 120

    const summary = summarizeStudentSkk(
      [
        { catalogKey: buildWajibKey(1), status: "verified", semesterIndex: 1 }, // 10 (expired)
        { catalogKey: buildWajibKey(2), status: "pending", semesterIndex: 3 }, // 10 -> 5 (valid, diff 2)
        { catalogKey: buildWajibKey(3), status: "rejected", semesterIndex: 1 }, // rejected
        { catalogKey: ketua237, status: "verified", semesterIndex: 5 }, // 70
        { catalogKey: odd25, status: "pending", semesterIndex: 5 }, // 25 -> 12
        { catalogKey: ketuaInt, status: "simulation", semesterIndex: 5 }, // 120 sim only
        { catalogKey: buildWajibKey(1), status: "verified", semesterIndex: 2 }, // 10 (expired dup key)
      ],
      { jenjang: "S1", currentSemesterIndex: 5 },
    );

    expect(summary.verifiedTotal).toBe(90); // 10 + 70 + 10
    expect(summary.pendingHalfTotal).toBe(17); // 5 + 12
    expect(summary.pendingFullPotential).toBe(35); // 10 + 25
    expect(summary.leaderboardTotal).toBe(107);
    expect(summary.simulationTotal).toBe(245); // 90 + 35 + 120
    expect(summary.currentSemesterLeaderboardTotal).toBe(82); // 70 + 12
    expect(summary.currentSemesterSimulationTotal).toBe(215); // 70 + 25 + 120
    expect(summary.targetPerSemester).toBe(125);
    expect(summary.targetGraduation).toBe(1000);
    expect(summary.predikatSemesterBerjalan).toBe("Kurang");
    expect(summary.predikatLeaderboardAkhirStudi).toBe("Kurang");
    expect(summary.predikatVerifiedAkhirStudi).toBe("Kurang");
    expect(summary.missingWajibKeys).toEqual(["wajib:3"]);
    expect(summary.missingVerifiedWajibKeys).toEqual(["wajib:2", "wajib:3"]);
    expect(summary.canApplyTranscript).toBe(false);
    expect(summary.projectedCanApplyTranscript).toBe(false);
    expect(summary.expiredOfficialEntryKeys).toEqual(["wajib:1"]);

    const eligibleSummary = summarizeStudentSkk(
      [
        { catalogKey: buildWajibKey(1), status: "verified", semesterIndex: 4 },
        { catalogKey: buildWajibKey(2), status: "verified", semesterIndex: 4 },
        { catalogKey: buildWajibKey(3), status: "verified", semesterIndex: 4 },
        { catalogKey: ketuaInt, status: "verified", semesterIndex: 5 },
      ],
      { jenjang: "D3", currentSemesterIndex: 5 },
    );

    expect(eligibleSummary.targetGraduation).toBe(750);
    expect(eligibleSummary.missingWajibKeys).toEqual([]);
    expect(eligibleSummary.missingVerifiedWajibKeys).toEqual([]);
    expect(eligibleSummary.canApplyTranscript).toBe(true);
    expect(eligibleSummary.projectedCanApplyTranscript).toBe(true);
  });

  it("throws on unknown catalogKey", () => {
    expect(() =>
      summarizeStudentSkk(
        [{ catalogKey: "pilihan:999:999:999:999", status: "verified", semesterIndex: 1 }],
        { jenjang: "S1", currentSemesterIndex: 1 },
      ),
    ).toThrow(/Unknown SKPI catalogKey/);
  });

  it("summarizes 1,000 entries under 50 ms across 7 runs", () => {
    const sampleKeys = ALL_CATALOG_ITEMS.map((item) => item.key);
    const statuses = ["verified", "pending", "simulation", "rejected"] as const;
    const entries: SkkActivityInput[] = Array.from({ length: 1000 }, (_, i) => ({
      catalogKey: sampleKeys[i % sampleKeys.length],
      status: statuses[i % statuses.length],
      semesterIndex: (i % 8) + 1,
    }));

    const durationsMs: number[] = [];
    for (let run = 0; run < 7; run++) {
      const start = performance.now();
      const summary = summarizeStudentSkk(entries, {
        jenjang: "S1",
        currentSemesterIndex: 8,
      });
      const elapsed = performance.now() - start;
      durationsMs.push(elapsed);

      expect(summary.scoredEntries).toHaveLength(1000);
      expect(summary.leaderboardTotal).toBeGreaterThan(0);
      expect(summary.simulationTotal).toBeGreaterThan(summary.leaderboardTotal);
    }

    const sorted = [...durationsMs].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const max = sorted[sorted.length - 1];

    expect(median).toBeLessThan(50);
    expect(max).toBeLessThan(50);
  });

  it("handles draft status as 0 points and excludes drafts from wajib and expiry tracking", () => {
    const summary = summarizeStudentSkk(
      [
        { catalogKey: buildWajibKey(1), status: "draft", semesterIndex: 1 },
        { catalogKey: buildWajibKey(2), status: "verified", semesterIndex: 5 },
      ],
      { jenjang: "S1", currentSemesterIndex: 5 },
    );

    expect(summary.draftCount).toBe(1);
    expect(summary.verifiedTotal).toBe(10);
    expect(summary.leaderboardTotal).toBe(10);
    expect(summary.simulationTotal).toBe(10);
    expect(summary.missingWajibKeys).toEqual(["wajib:1", "wajib:3"]);
    expect(summary.expiredOfficialEntryKeys).toEqual([]);
    expect(calculateLeaderboardPoints(120, "draft")).toBe(0);
    expect(calculateSimulationPoints(120, "draft")).toBe(0);
  });

  it("handles draft entries with empty or unresolved catalogKey as 0 points without throwing", () => {
    const summary = summarizeStudentSkk(
      [
        { catalogKey: "", status: "draft", semesterIndex: 1 },
        { catalogKey: buildWajibKey(1), status: "verified", semesterIndex: 5 },
      ],
      { jenjang: "S1", currentSemesterIndex: 5 },
    );

    expect(summary.draftCount).toBe(1);
    expect(summary.verifiedTotal).toBe(10);
    expect(summary.leaderboardTotal).toBe(10);
    expect(summary.simulationTotal).toBe(10);
    expect(summary.scoredEntries[0]).toEqual({
      catalogKey: "",
      kategori: "pilihan",
      status: "draft",
      basePoints: 0,
      leaderboardPoints: 0,
      simulationPoints: 0,
      isExpiredForOfficialClaim: true,
    });
  });

  it("caps active pending leaderboard points at 150 across overall and current semester totals", () => {
    const ketuaInt = "pilihan:1:1:1:1"; // bobot 120 -> 60 half pts
    expect(MAX_ACTIVE_PENDING_LEADERBOARD_POINTS).toBe(150);

    // 7 x Ketua Internasional (120 * 0.5 = 60 each) = 420 raw pending half pts -> wait, let's check exact 400:
    // 6 x 60 (360) + 1 x pilihan:4:9:1:237 (bobot 70 -> 35) + 1 x buildWajibKey(1) (bobot 10 -> 5) = 400 raw pending
    const entries: SkkActivityInput[] = [
      ...Array.from({ length: 6 }, () => ({
        catalogKey: ketuaInt,
        status: "pending" as const,
        semesterIndex: 5,
      })),
      {
        catalogKey: buildPilihanKey(4, 9, 1, 237), // 70 -> 35
        status: "pending",
        semesterIndex: 5,
      },
      {
        catalogKey: buildWajibKey(1), // 10 -> 5
        status: "pending",
        semesterIndex: 5,
      },
      {
        catalogKey: buildWajibKey(2), // 10 verified
        status: "verified",
        semesterIndex: 5,
      },
    ];

    const summary = summarizeStudentSkk(entries, {
      jenjang: "S1",
      currentSemesterIndex: 5,
    });

    expect(summary.rawPendingHalfTotal).toBe(400);
    expect(summary.effectivePendingLeaderboardTotal).toBe(150);
    expect(summary.pendingHalfTotal).toBe(150);
    expect(summary.pendingPointsCapped).toBe(250);
    expect(summary.verifiedTotal).toBe(10);
    expect(summary.leaderboardTotal).toBe(160);
    expect(summary.currentSemesterLeaderboardTotal).toBe(160);
    expect(summary.isPendingBlocked).toBe(false);
  });

  it("blocks pending leaderboard points when rejectionCount reaches threshold or pendingBlocked is true", () => {
    const ketuaInt = "pilihan:1:1:1:1"; // 120 -> 60 pending half pts
    const entries: SkkActivityInput[] = [
      { catalogKey: ketuaInt, status: "pending", semesterIndex: 5 },
      { catalogKey: buildWajibKey(1), status: "verified", semesterIndex: 5 },
    ];

    expect(REJECTION_PENALTY_THRESHOLD).toBe(3);

    const underThreshold = summarizeStudentSkk(entries, {
      jenjang: "S1",
      currentSemesterIndex: 5,
      rejectionCount: 2,
    });
    expect(underThreshold.isPendingBlocked).toBe(false);
    expect(underThreshold.effectivePendingLeaderboardTotal).toBe(60);
    expect(underThreshold.leaderboardTotal).toBe(70);

    const atThreshold = summarizeStudentSkk(entries, {
      jenjang: "S1",
      currentSemesterIndex: 5,
      rejectionCount: 3,
    });
    expect(atThreshold.isPendingBlocked).toBe(true);
    expect(atThreshold.rawPendingHalfTotal).toBe(60);
    expect(atThreshold.effectivePendingLeaderboardTotal).toBe(0);
    expect(atThreshold.pendingHalfTotal).toBe(0);
    expect(atThreshold.pendingPointsCapped).toBe(60);
    expect(atThreshold.leaderboardTotal).toBe(10);
    expect(atThreshold.currentSemesterLeaderboardTotal).toBe(10);

    const explicitlyBlocked = summarizeStudentSkk(entries, {
      jenjang: "S1",
      currentSemesterIndex: 5,
      pendingBlocked: true,
    });
    expect(explicitlyBlocked.isPendingBlocked).toBe(true);
    expect(explicitlyBlocked.effectivePendingLeaderboardTotal).toBe(0);
  });

  it("validates AcademicTerm format and computes term distance", () => {
    expect(isValidAcademicTerm("2025-ganjil")).toBe(true);
    expect(isValidAcademicTerm("2025-genap")).toBe(true);
    expect(isValidAcademicTerm("2025-pendek")).toBe(false);
    expect(isValidAcademicTerm("25-ganjil")).toBe(false);
    expect(isValidAcademicTerm("")).toBe(false);

    expect(academicTermDistance("2025-ganjil", "2025-ganjil")).toBe(0);
    expect(academicTermDistance("2025-ganjil", "2025-genap")).toBe(1);
    expect(academicTermDistance("2025-ganjil", "2026-ganjil")).toBe(2);
    expect(academicTermDistance("2025-ganjil", "2026-genap")).toBe(3);
  });
});

describe("USK faculty and prodi registry", () => {
  it("loads all 12 official USK faculties with unique prodi codes", () => {
    expect(USK_FACULTIES).toHaveLength(12);
    expect(USK_PRODI_LIST.length).toBeGreaterThan(60);
    expect(PRODI_BY_CODE.size).toBe(USK_PRODI_LIST.length);

    const informatika = getProdiByCode("fmipa-s1-informatika");
    expect(informatika).toEqual({
      code: "fmipa-s1-informatika",
      name: "Informatika",
      facultyCode: "FMIPA",
      facultyName: "Fakultas Matematika dan Ilmu Pengetahuan Alam",
      jenjang: "S1",
    });

    const d3Akuntansi = getProdiByCode("feb-d3-akuntansi");
    expect(d3Akuntansi?.jenjang).toBe("D3");
    expect(d3Akuntansi?.facultyCode).toBe("FEB");
    expect(getProdiByCode("unknown-prodi")).toBeUndefined();
  });

  it("lists prodi by faculty and searches by query and jenjang", () => {
    expect(listProdiByFaculty("FMIPA")).toHaveLength(9);
    expect(listProdiByFaculty("FKep")).toHaveLength(1);
    expect(listProdiByFaculty("UNKNOWN")).toEqual([]);

    const d3Results = searchProdi("akuntansi", "D3");
    expect(d3Results).toHaveLength(1);
    expect(d3Results[0]?.code).toBe("feb-d3-akuntansi");

    const allAkuntansi = searchProdi("akuntansi");
    expect(allAkuntansi).toHaveLength(2);
  });
});
