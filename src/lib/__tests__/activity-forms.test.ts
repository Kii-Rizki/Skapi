import { describe, expect, it } from "vitest";
import { getCatalogItemByKey, listPartisipasiByTingkat } from "@/domain/skpi/catalog";
import {
  CLIENT_MAX_FILES_PER_UPLOAD,
  CLIENT_MAX_PROOF_FILE_BYTES,
  buildOfficialAssistantData,
  createRubricStateFromKey,
  filterRubricQuickSearch,
  formatBytesReadable,
  formatCatalogSearchLabel,
  formatPartisipasiOptionLabel,
  getDuplicatePartisipasiLabels,
  getTrustStatusMeta,
  mapActivityApiError,
  selectPilihanBidang,
  selectPilihanKegiatan,
  selectPilihanPartisipasi,
  selectPilihanTingkat,
  selectRubricKategori,
  selectWajibKegiatan,
  validateActivityFormClient,
  validateClientPdfBatch,
  validateClientPdfFile,
  type ClientActivity,
} from "@/lib/activity-forms";

describe("activity-forms RubricPicker state machine", () => {
  it("handles Wajib selection across all 3 official items", () => {
    const initial = createRubricStateFromKey();
    expect(initial.kategori).toBe("pilihan");
    expect(initial.catalogKey).toBe("");

    const wajibMode = selectRubricKategori(initial, "wajib");
    expect(wajibMode.kategori).toBe("wajib");
    expect(wajibMode.wajibKegiatanId).toBeNull();
    expect(wajibMode.catalogKey).toBe("");

    const pakarmaruUniv = selectWajibKegiatan(1);
    expect(pakarmaruUniv.catalogKey).toBe("wajib:1");
    expect(pakarmaruUniv.wajibKegiatanId).toBe(1);

    const pakarmaruFak = selectWajibKegiatan(2);
    expect(pakarmaruFak.catalogKey).toBe("wajib:2");

    const pembinaanKarakter = selectWajibKegiatan(3);
    expect(pembinaanKarakter.catalogKey).toBe("wajib:3");

    const cleared = selectWajibKegiatan(null);
    expect(cleared.catalogKey).toBe("");
  });

  it("handles Pilihan cascading selection and resets downstream fields", () => {
    const step1 = selectPilihanBidang(4);
    expect(step1.bidangId).toBe(4);
    expect(step1.kegiatanId).toBeNull();
    expect(step1.catalogKey).toBe("");

    const step2 = selectPilihanKegiatan(step1, 9);
    expect(step2.kegiatanId).toBe(9);
    expect(step2.tingkatId).toBeNull();
    expect(step2.catalogKey).toBe("");

    const step3 = selectPilihanTingkat(step2, 1);
    expect(step3.tingkatId).toBe(1);
    expect(step3.partisipasiId).toBeNull();
    expect(step3.catalogKey).toBe("");

    const step4 = selectPilihanPartisipasi(step3, "pilihan:4:9:1:252");
    expect(step4.partisipasiId).toBe(252);
    expect(step4.catalogKey).toBe("pilihan:4:9:1:252");

    // Changing tingkat resets partisipasi and catalogKey
    const changedTingkat = selectPilihanTingkat(step4, 2);
    expect(changedTingkat.tingkatId).toBe(2);
    expect(changedTingkat.partisipasiId).toBeNull();
    expect(changedTingkat.catalogKey).toBe("");

    // Changing kegiatan resets tingkat, partisipasi, and catalogKey
    const changedKegiatan = selectPilihanKegiatan(step4, 8);
    expect(changedKegiatan.kegiatanId).toBe(8);
    expect(changedKegiatan.tingkatId).toBeNull();
    expect(changedKegiatan.partisipasiId).toBeNull();
    expect(changedKegiatan.catalogKey).toBe("");

    // Changing bidang resets everything downstream
    const changedBidang = selectPilihanBidang(3);
    expect(changedBidang.bidangId).toBe(3);
    expect(changedBidang.kegiatanId).toBeNull();
    expect(changedBidang.tingkatId).toBeNull();
    expect(changedBidang.partisipasiId).toBeNull();
    expect(changedBidang.catalogKey).toBe("");

    // Rehydrating from key sets all fields
    const rehydrated = createRubricStateFromKey("pilihan:4:9:1:237");
    expect(rehydrated).toEqual({
      kategori: "pilihan",
      wajibKegiatanId: null,
      bidangId: 4,
      kegiatanId: 9,
      tingkatId: 1,
      partisipasiId: 237,
      catalogKey: "pilihan:4:9:1:237",
    });
  });

  it("disambiguates duplicate Ketua IDs 237 and 252 in options and quick search", () => {
    const siblings = listPartisipasiByTingkat(4, 9, 1);
    const duplicates = getDuplicatePartisipasiLabels(siblings);
    expect(duplicates.has("Ketua")).toBe(true);
    expect(duplicates.has("Anggota")).toBe(false);

    const item237 = siblings.find((item) => item.partisipasiId === 237)!;
    const item252 = siblings.find((item) => item.partisipasiId === 252)!;
    const anggota = siblings.find((item) => item.partisipasiId === 238)!;

    expect(formatPartisipasiOptionLabel(item237, siblings)).toBe(
      "Ketua (ID 237) - 70 SKK",
    );
    expect(formatPartisipasiOptionLabel(item252, siblings)).toBe(
      "Ketua (ID 252) - 70 SKK",
    );
    expect(formatPartisipasiOptionLabel(anggota, siblings)).toBe(
      "Anggota - 50 SKK",
    );

    expect(formatCatalogSearchLabel(item237)).toContain("(ID 237)");
    expect(formatCatalogSearchLabel(item252)).toContain("(ID 252)");
    expect(formatCatalogSearchLabel(anggota)).not.toContain("(ID 238)");

    const search237 = filterRubricQuickSearch("237");
    expect(search237.map((item) => item.key)).toEqual(["pilihan:4:9:1:237"]);

    const search252 = filterRubricQuickSearch("252");
    expect(search252.map((item) => item.key)).toEqual(["pilihan:4:9:1:252"]);

    const searchHibahKetua = filterRubricQuickSearch(
      "hibah pengabdian internasional ketua",
    );
    const matchedKeys = searchHibahKetua.map((item) => item.key);
    expect(matchedKeys).toContain("pilihan:4:9:1:237");
    expect(matchedKeys).toContain("pilihan:4:9:1:252");
    const labels237And252 = searchHibahKetua
      .filter(
        (item) =>
          item.key === "pilihan:4:9:1:237" || item.key === "pilihan:4:9:1:252",
      )
      .map((item) => formatCatalogSearchLabel(item));
    expect(labels237And252).toHaveLength(2);
    expect(labels237And252[0]).not.toBe(labels237And252[1]);
  });
});

describe("activity-forms PDF validation", () => {
  it("accepts exact 1 MB PDF and rejects 1_048_577 bytes, empty, non-PDF MIME, and non-.pdf extension", () => {
    expect(
      validateClientPdfFile({
        name: "sertifikat-pas.pdf",
        type: "application/pdf",
        size: CLIENT_MAX_PROOF_FILE_BYTES,
      }),
    ).toEqual({ ok: true });

    expect(
      validateClientPdfFile({
        name: "sertifikat-param.pdf",
        type: "application/x-pdf; charset=binary",
        size: 1024,
      }),
    ).toEqual({ ok: true });

    const oversized = validateClientPdfFile({
      name: "kebesaran.pdf",
      type: "application/pdf",
      size: CLIENT_MAX_PROOF_FILE_BYTES + 1,
    });
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) {
      expect(oversized.error).toContain("kebesaran.pdf");
      expect(oversized.error).toContain("1 MB");
    }

    const empty = validateClientPdfFile({
      name: "kosong.pdf",
      type: "application/pdf",
      size: 0,
    });
    expect(empty.ok).toBe(false);

    const wrongExt = validateClientPdfFile({
      name: "foto.png",
      type: "application/pdf",
      size: 512,
    });
    expect(wrongExt.ok).toBe(false);

    const wrongMime = validateClientPdfFile({
      name: "palsu.pdf",
      type: "image/jpeg",
      size: 512,
    });
    expect(wrongMime.ok).toBe(false);
    if (!wrongMime.ok) {
      expect(wrongMime.error).toContain("1 MB");
    }
  });

  it("enforces max files per batch in validateClientPdfBatch and formats bytes", () => {
    const files = Array.from({ length: 4 }, (_, index) => ({
      name: `doc-${index + 1}.pdf`,
      type: "application/pdf",
      size: 2048,
    }));

    const batch = validateClientPdfBatch(files, 18, CLIENT_MAX_FILES_PER_UPLOAD);
    expect(batch.validFiles).toHaveLength(2);
    expect(batch.errors).toHaveLength(2);
    expect(batch.errors[0]).toContain("20");

    expect(formatBytesReadable(512)).toBe("512 B");
    expect(formatBytesReadable(2048)).toBe("2.0 KB");
    expect(formatBytesReadable(CLIENT_MAX_PROOF_FILE_BYTES)).toBe("1.00 MB");
  });
});

describe("activity-forms validation, error mapping, and official assistant", () => {
  it("validates activity form fields and maps backend errors to Indonesian", () => {
    expect(
      validateActivityFormClient({
        catalogKey: "pilihan:4:9:1:252",
        tahunAjaran: 2026,
        academicTerm: "2026-ganjil",
        semesterIndex: 5,
        namaKegiatan: "Hibah Pengabdian Desa",
        lokasi: "Banda Aceh",
      }),
    ).toEqual({ ok: true });

    const missingCatalog = validateActivityFormClient({
      catalogKey: "",
      tahunAjaran: 2026,
      academicTerm: "2026-ganjil",
      semesterIndex: 5,
      namaKegiatan: "Kegiatan",
      lokasi: "Banda Aceh",
    });
    expect(missingCatalog.ok).toBe(false);

    const longLokasi = validateActivityFormClient({
      catalogKey: "wajib:1",
      tahunAjaran: 2026,
      academicTerm: "2026-ganjil",
      semesterIndex: 1,
      namaKegiatan: "Pakarmaru",
      lokasi: "x".repeat(491),
    });
    expect(longLokasi.ok).toBe(false);

    expect(
      mapActivityApiError(400, {
        error: "PDF file size exceeds the 1 MB maximum limit",
      }),
    ).toContain("1 MB");
    expect(
      mapActivityApiError(409, {
        error: "Duplicate PDF file already uploaded by this user",
      }),
    ).toContain("sudah pernah");
    expect(mapActivityApiError(401, null)).toContain("masuk kembali");
  });

  it("builds Official Assistant columns in Daftar-Kolom-SKPI order and resolves Table 2.1 signers", () => {
    const pilihanActivity: ClientActivity = {
      id: "act-1",
      userId: "user-1",
      kategori: "pilihan",
      catalogKey: "pilihan:4:9:1:252",
      bidangId: 4,
      kegiatanId: 9,
      tingkatId: 1,
      partisipasiId: 252,
      tahunAjaran: 2026,
      academicTerm: "2026-ganjil",
      semesterIndex: 6,
      namaKegiatan: "Pengabdian Masyarakat Internasional",
      lokasi: "Banda Aceh, Aceh",
      bobot: 70,
      trustStatus: "pending",
      sudahInputResmi: false,
      createdAt: "2026-12-11T00:00:00.000Z",
      updatedAt: "2026-12-11T00:00:00.000Z",
      proofs: [
        {
          id: "p-1",
          activityEntryId: "act-1",
          originalFilename: "sk-hibah.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1234,
          sha256: "abc",
          createdAt: "2026-12-11T00:00:00.000Z",
        },
      ],
    };

    const pilihanAssistant = buildOfficialAssistantData(pilihanActivity);
    expect(pilihanAssistant.columns.map((c) => c.id)).toEqual([
      "kategori",
      "tahunAjaran",
      "namaKegiatan",
      "bidang",
      "kegiatan",
      "tingkat",
      "partisipasi",
      "berkas",
      "lokasi",
    ]);
    expect(pilihanAssistant.columns[0].value).toBe("Pilihan");
    expect(pilihanAssistant.columns[6].note).toContain("252");
    expect(pilihanAssistant.columns[7]).toMatchObject({
      value: "sk-hibah.pdf",
      copyable: true,
    });
    expect(pilihanAssistant.signer?.tingkatLabel).toBe("Internasional");
    expect(pilihanAssistant.signerFallbackNote).toBeNull();

    const wajibFakultasItem = getCatalogItemByKey("wajib:2")!;
    const wajibFakultasActivity: ClientActivity = {
      id: "act-2",
      userId: "user-1",
      kategori: "wajib",
      catalogKey: wajibFakultasItem.key,
      bidangId: null,
      kegiatanId: 2,
      tingkatId: null,
      partisipasiId: null,
      tahunAjaran: 2025,
      academicTerm: "2025-ganjil",
      semesterIndex: 1,
      namaKegiatan: "Pakarmaru Fakultas Teknik",
      lokasi: "Darussalam, Banda Aceh",
      bobot: 10,
      trustStatus: "simulation",
      sudahInputResmi: false,
      createdAt: "2026-12-11T00:00:00.000Z",
      updatedAt: "2026-12-11T00:00:00.000Z",
      proofs: [],
    };

    const wajibAssistant = buildOfficialAssistantData(wajibFakultasActivity);
    expect(wajibAssistant.columns.map((c) => c.id)).toEqual([
      "kategori",
      "tahunAjaran",
      "kegiatan",
      "partisipasi",
      "namaKegiatan",
      "berkas",
      "lokasi",
    ]);
    expect(wajibAssistant.columns[0].value).toBe("Wajib");
    expect(wajibAssistant.columns[5]).toMatchObject({
      value: "Belum ada berkas PDF",
      copyable: false,
    });
    expect(wajibAssistant.signer?.tingkatLabel).toBe("Fakultas");

    const univAssistant = buildOfficialAssistantData({
      ...wajibFakultasActivity,
      catalogKey: "wajib:1",
      kegiatanId: 1,
    });
    expect(univAssistant.signer?.tingkatLabel).toBe("Universitas");

    // Non-table tingkat (Publikasi Jurnal Terindeks Internasional) returns fallback note
    const pubAssistant = buildOfficialAssistantData({
      ...pilihanActivity,
      catalogKey: "pilihan:5:11:1:264",
      bidangId: 5,
      kegiatanId: 11,
      tingkatId: 1,
      partisipasiId: 264,
    });
    expect(pubAssistant.signer).toBeNull();
    expect(pubAssistant.signerFallbackNote).toBeTruthy();

    expect(getTrustStatusMeta("pending").label).toBe("Menunggu Verifikasi");
  });
});
