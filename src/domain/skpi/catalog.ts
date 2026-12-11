import rawCatalog from "./data/skpi-kemungkinan.json";
import type {
  CatalogItem,
  CatalogKey,
  PilihanCatalogItem,
  SignerRequirement,
  WajibCatalogItem,
} from "./types";

const DEFAULT_PILIHAN_BERKAS = "Sertifikat/SK/SP";
const DEFAULT_SEARCH_LIMIT = 25;

export interface BidangOption {
  bidangId: number;
  bidang: string;
}

export interface KegiatanOption {
  kegiatanId: number;
  kegiatan: string;
}

export interface TingkatOption {
  tingkatId: number;
  tingkat: string;
}

export function buildWajibKey(kegiatanId: number): CatalogKey {
  return `wajib:${kegiatanId}`;
}

export function buildPilihanKey(
  bidangId: number,
  kegiatanId: number,
  tingkatId: number,
  partisipasiId: number,
): CatalogKey {
  return `pilihan:${bidangId}:${kegiatanId}:${tingkatId}:${partisipasiId}`;
}

const wajibItems: WajibCatalogItem[] = rawCatalog.wajib.item.map((item) => ({
  key: buildWajibKey(item.kegiatan_id),
  kategori: "wajib",
  kegiatanId: item.kegiatan_id,
  kegiatan: item.kegiatan,
  partisipasi: item.partisipasi,
  bobot: item.bobot,
  berkas: item.berkas,
}));

const pilihanItems: PilihanCatalogItem[] = [];
const bidangOptions: BidangOption[] = [];
const kegiatanByBidang = new Map<number, KegiatanOption[]>();
const tingkatByKegiatan = new Map<string, TingkatOption[]>();
const partisipasiByTingkat = new Map<string, PilihanCatalogItem[]>();

for (const bidang of rawCatalog.pilihan.bidang) {
  bidangOptions.push({
    bidangId: bidang.bidang_id,
    bidang: bidang.bidang,
  });

  const kegiatanList: KegiatanOption[] = [];
  for (const kegiatan of bidang.kegiatan) {
    kegiatanList.push({
      kegiatanId: kegiatan.kegiatan_id,
      kegiatan: kegiatan.kegiatan,
    });

    const tingkatList: TingkatOption[] = [];
    for (const tingkat of kegiatan.tingkat) {
      tingkatList.push({
        tingkatId: tingkat.tingkat_id,
        tingkat: tingkat.tingkat,
      });

      const partisipasiList: PilihanCatalogItem[] = [];
      for (const partisipasi of tingkat.partisipasi) {
        const entry: PilihanCatalogItem = {
          key: buildPilihanKey(
            bidang.bidang_id,
            kegiatan.kegiatan_id,
            tingkat.tingkat_id,
            partisipasi.partisipasi_id,
          ),
          kategori: "pilihan",
          bidangId: bidang.bidang_id,
          bidang: bidang.bidang,
          kegiatanId: kegiatan.kegiatan_id,
          kegiatan: kegiatan.kegiatan,
          tingkatId: tingkat.tingkat_id,
          tingkat: tingkat.tingkat,
          partisipasiId: partisipasi.partisipasi_id,
          partisipasi: partisipasi.partisipasi,
          bobot: partisipasi.bobot,
          berkas: DEFAULT_PILIHAN_BERKAS,
        };
        pilihanItems.push(entry);
        partisipasiList.push(entry);
      }

      partisipasiByTingkat.set(
        `${bidang.bidang_id}:${kegiatan.kegiatan_id}:${tingkat.tingkat_id}`,
        partisipasiList,
      );
    }

    tingkatByKegiatan.set(
      `${bidang.bidang_id}:${kegiatan.kegiatan_id}`,
      tingkatList,
    );
  }

  kegiatanByBidang.set(bidang.bidang_id, kegiatanList);
}

const allCatalogItems: CatalogItem[] = [...wajibItems, ...pilihanItems];
const catalogByKey = new Map<CatalogKey, CatalogItem>();

for (const item of allCatalogItems) {
  if (catalogByKey.has(item.key)) {
    throw new Error(`Duplicate SKPI catalog key detected: ${item.key}`);
  }
  catalogByKey.set(item.key, item);
}

const searchableIndex = allCatalogItems.map((item) => ({
  item,
  text:
    item.kategori === "wajib"
      ? `${item.kegiatan} ${item.partisipasi}`.toLowerCase()
      : `${item.bidang} ${item.kegiatan} ${item.tingkat} ${item.partisipasi}`.toLowerCase(),
}));

export const WAJIB_ITEMS: readonly WajibCatalogItem[] = wajibItems;
export const PILIHAN_ITEMS: readonly PilihanCatalogItem[] = pilihanItems;
export const ALL_CATALOG_ITEMS: readonly CatalogItem[] = allCatalogItems;
export const CATALOG_BY_KEY: ReadonlyMap<CatalogKey, CatalogItem> = catalogByKey;

export function getCatalogItemByKey(key: CatalogKey): CatalogItem | undefined {
  return catalogByKey.get(key);
}

export function listBidang(): BidangOption[] {
  return [...bidangOptions];
}

export function listKegiatanByBidang(bidangId: number): KegiatanOption[] {
  return [...(kegiatanByBidang.get(bidangId) ?? [])];
}

export function listTingkatByKegiatan(
  bidangId: number,
  kegiatanId: number,
): TingkatOption[] {
  return [...(tingkatByKegiatan.get(`${bidangId}:${kegiatanId}`) ?? [])];
}

export function listPartisipasiByTingkat(
  bidangId: number,
  kegiatanId: number,
  tingkatId: number,
): PilihanCatalogItem[] {
  return [
    ...(partisipasiByTingkat.get(
      `${bidangId}:${kegiatanId}:${tingkatId}`,
    ) ?? []),
  ];
}

export function searchCatalog(
  query: string,
  limit: number = DEFAULT_SEARCH_LIMIT,
): CatalogItem[] {
  if (limit <= 0) {
    return [];
  }

  const normalized = query.trim().toLowerCase();
  if (normalized.length === 0) {
    return allCatalogItems.slice(0, limit);
  }

  const tokens = normalized.split(/\s+/);
  const matches: CatalogItem[] = [];

  for (const entry of searchableIndex) {
    if (tokens.every((token) => entry.text.includes(token))) {
      matches.push(entry.item);
      if (matches.length >= limit) {
        break;
      }
    }
  }

  return matches;
}

export const TABLE_2_1_SIGNER_REQUIREMENTS: readonly SignerRequirement[] = [
  {
    tingkatLabel: "Internasional",
    kriteria:
      "Menggunakan Bahasa resmi PBB (Arab, Inggris, Perancis, Rusia, Spanyol dan Tiongkok), minimal diikuti 5 negara di dunia, di luar regional.",
    penandatangan: "Pimpinan Lembaga Internasional resmi berbadan hukum",
  },
  {
    tingkatLabel: "Regional",
    kriteria:
      "Menggunakan Bahasa resmi PBB (Arab, Inggris, Perancis, Rusia, Spanyol dan Tiongkok), minimal diikuti 3 negara di Kawasan Asia Tenggara",
    penandatangan: "Pimpinan Lembaga Regional resmi berbadan hukum",
  },
  {
    tingkatLabel: "Nasional",
    kriteria: "Minimal diikuti 4 Provinsi",
    penandatangan: "Pimpinan Lembaga Nasional resmi berbadan hukum",
  },
  {
    tingkatLabel: "Daerah",
    kriteria: "Minimal diikuti 5 Kabupaten/Kota",
    penandatangan: "Pimpinan Lembaga Daerah resmi berbadan hukum",
  },
  {
    tingkatLabel: "Universitas",
    kriteria:
      "Dilaksanakan oleh lembaga/organisasi resmi di tingkat Universitas",
    penandatangan: "Rektor atau Wakil Rektor resmi berbadan hukum",
  },
  {
    tingkatLabel: "Fakultas",
    kriteria: "Dilaksanakan oleh lembaga/organisasi resmi di tingkat Fakultas",
    penandatangan: "Dekan atau Wakil Dekan resmi berbadan hukum",
  },
  {
    tingkatLabel: "Prodi/Jurusan",
    kriteria:
      "Dilaksanakan oleh lembaga/organisasi resmi di tingkat Prodi/ Jurusan",
    penandatangan: "Koordinator Prodi/ Jurusan resmi berbadan hukum",
  },
];

const [
  REQ_INTERNASIONAL,
  REQ_REGIONAL,
  REQ_NASIONAL,
  REQ_DAERAH,
  REQ_UNIVERSITAS,
  REQ_FAKULTAS,
  REQ_PRODI,
] = TABLE_2_1_SIGNER_REQUIREMENTS;

const SIGNER_REQUIREMENT_BY_LABEL = new Map<string, SignerRequirement>([
  ["internasional", REQ_INTERNASIONAL],
  ["regional", REQ_REGIONAL],
  ["nasional", REQ_NASIONAL],
  ["daerah", REQ_DAERAH],
  ["daerah/wilayah", REQ_DAERAH],
  ["provinsi/wilayah", REQ_DAERAH],
  ["wilayah", REQ_DAERAH],
  ["kabupaten/kota", REQ_DAERAH],
  ["universitas", REQ_UNIVERSITAS],
  ["kabupaten/kota/universitas", REQ_UNIVERSITAS],
  ["fakultas", REQ_FAKULTAS],
  ["fakultas/prodi/jurusan", REQ_FAKULTAS],
  ["prodi/jurusan", REQ_PRODI],
]);

export function getSignerRequirement(
  tingkat: string,
): SignerRequirement | undefined {
  const normalized = tingkat
    .trim()
    .toLowerCase()
    .replace(/\s*\/\s*/g, "/");
  return SIGNER_REQUIREMENT_BY_LABEL.get(normalized);
}
