import type { JenjangStudi } from "./types";

export interface UskFaculty {
  code: string;
  name: string;
}

export interface UskProdiOption {
  code: string;
  name: string;
  facultyCode: string;
  facultyName: string;
  jenjang: JenjangStudi;
}

interface FacultySeed {
  code: string;
  name: string;
  programs: readonly {
    jenjang: JenjangStudi;
    names: readonly string[];
  }[];
}

const FACULTY_SEEDS: readonly FacultySeed[] = [
  {
    code: "FEB",
    name: "Fakultas Ekonomi dan Bisnis",
    programs: [
      {
        jenjang: "S1",
        names: [
          "Ekonomi Pembangunan",
          "Manajemen",
          "Akuntansi",
          "Ekonomi Islam",
          "Kewirausahaan",
        ],
      },
      {
        jenjang: "D3",
        names: [
          "Akuntansi",
          "Manajemen Perusahaan",
          "Keuangan dan Perbankan",
          "Sekretari",
        ],
      },
    ],
  },
  {
    code: "FT",
    name: "Fakultas Teknik",
    programs: [
      {
        jenjang: "S1",
        names: [
          "Teknik Sipil",
          "Teknik Mesin",
          "Teknik Kimia",
          "Teknik Elektro",
          "Arsitektur",
          "Teknik Industri",
          "Teknik Pertambangan",
          "Teknik Geofisika",
          "Teknik Komputer",
          "Perencanaan Wilayah dan Kota",
        ],
      },
      {
        jenjang: "D3",
        names: [
          "Teknik Sipil",
          "Teknik Mesin",
          "Teknik Listrik",
          "Manajemen Informatika",
        ],
      },
    ],
  },
  {
    code: "FP",
    name: "Fakultas Pertanian",
    programs: [
      {
        jenjang: "S1",
        names: [
          "Agroteknologi",
          "Agribisnis",
          "Ilmu Tanah",
          "Proteksi Tanaman",
          "Peternakan",
          "Teknologi Hasil Pertanian",
          "Teknik Pertanian dan Biosistem",
          "Kehutanan",
        ],
      },
      {
        jenjang: "D3",
        names: ["Manajemen Agribisnis", "Budidaya Peternakan"],
      },
    ],
  },
  {
    code: "FKIP",
    name: "Fakultas Keguruan dan Ilmu Pendidikan",
    programs: [
      {
        jenjang: "S1",
        names: [
          "Pendidikan Bahasa Indonesia",
          "Pendidikan Bahasa Inggris",
          "Pendidikan Sejarah",
          "Pendidikan Ekonomi",
          "Pendidikan Pancasila dan Kewarganegaraan",
          "Pendidikan Geografi",
          "Bimbingan dan Konseling",
          "Pendidikan Jasmani Kesehatan dan Rekreasi",
          "Pendidikan Kepelatihan Olahraga",
          "Pendidikan Seni Drama Tari dan Musik",
          "Pendidikan Matematika",
          "Pendidikan Biologi",
          "Pendidikan Fisika",
          "Pendidikan Kimia",
          "Pendidikan Teknik Mesin",
          "Pendidikan Teknik Bangunan",
          "Pendidikan Kesejahteraan Keluarga",
          "Pendidikan Guru Sekolah Dasar",
          "Pendidikan Guru Pendidikan Anak Usia Dini",
          "Pendidikan Teknologi Informasi",
        ],
      },
    ],
  },
  {
    code: "FMIPA",
    name: "Fakultas Matematika dan Ilmu Pengetahuan Alam",
    programs: [
      {
        jenjang: "S1",
        names: [
          "Matematika",
          "Statistika",
          "Fisika",
          "Kimia",
          "Biologi",
          "Farmasi",
          "Informatika",
          "Aktuaria",
          "Ilmu Lingkungan",
        ],
      },
    ],
  },
  {
    code: "FK",
    name: "Fakultas Kedokteran",
    programs: [
      {
        jenjang: "S1",
        names: ["Pendidikan Dokter", "Psikologi", "Gizi"],
      },
    ],
  },
  {
    code: "FKH",
    name: "Fakultas Kedokteran Hewan",
    programs: [
      {
        jenjang: "S1",
        names: ["Pendidikan Dokter Hewan"],
      },
      {
        jenjang: "D3",
        names: ["Kesehatan Hewan"],
      },
    ],
  },
  {
    code: "FH",
    name: "Fakultas Hukum",
    programs: [
      {
        jenjang: "S1",
        names: ["Ilmu Hukum"],
      },
    ],
  },
  {
    code: "FISIP",
    name: "Fakultas Ilmu Sosial dan Ilmu Politik",
    programs: [
      {
        jenjang: "S1",
        names: [
          "Ilmu Politik",
          "Sosiologi",
          "Ilmu Komunikasi",
          "Ilmu Pemerintahan",
          "Antropologi",
        ],
      },
    ],
  },
  {
    code: "FKP",
    name: "Fakultas Kelautan dan Perikanan",
    programs: [
      {
        jenjang: "S1",
        names: [
          "Ilmu Kelautan",
          "Budidaya Perairan",
          "Manajemen Sumber Daya Perairan",
          "Pemanfaatan Sumber Daya Perikanan",
          "Teknologi Hasil Perikanan",
        ],
      },
    ],
  },
  {
    code: "FKep",
    name: "Fakultas Keperawatan",
    programs: [
      {
        jenjang: "S1",
        names: ["Ilmu Keperawatan"],
      },
    ],
  },
  {
    code: "FKG",
    name: "Fakultas Kedokteran Gigi",
    programs: [
      {
        jenjang: "S1",
        names: ["Pendidikan Dokter Gigi"],
      },
    ],
  },
];

function slugifyProdiPart(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function buildProdiRegistry(): {
  faculties: readonly UskFaculty[];
  prodiList: readonly UskProdiOption[];
  prodiByCode: ReadonlyMap<string, UskProdiOption>;
} {
  const faculties: UskFaculty[] = [];
  const prodiList: UskProdiOption[] = [];
  const prodiByCode = new Map<string, UskProdiOption>();

  for (const faculty of FACULTY_SEEDS) {
    faculties.push({ code: faculty.code, name: faculty.name });

    for (const group of faculty.programs) {
      for (const name of group.names) {
        const code = `${slugifyProdiPart(faculty.code)}-${group.jenjang.toLowerCase()}-${slugifyProdiPart(name)}`;
        if (prodiByCode.has(code)) {
          throw new Error(`Duplicate USK prodi code detected: ${code}`);
        }
        const option: UskProdiOption = {
          code,
          name,
          facultyCode: faculty.code,
          facultyName: faculty.name,
          jenjang: group.jenjang,
        };
        prodiList.push(option);
        prodiByCode.set(code, option);
      }
    }
  }

  return {
    faculties,
    prodiList,
    prodiByCode,
  };
}

const REGISTRY = buildProdiRegistry();

export const USK_FACULTIES: readonly UskFaculty[] = REGISTRY.faculties;
export const USK_PRODI_LIST: readonly UskProdiOption[] = REGISTRY.prodiList;
export const PRODI_BY_CODE: ReadonlyMap<string, UskProdiOption> =
  REGISTRY.prodiByCode;

/**
 * Look up an official USK study program by its canonical kebab-case code.
 */
export function getProdiByCode(code: string): UskProdiOption | undefined {
  return PRODI_BY_CODE.get(code.trim().toLowerCase());
}

/**
 * List all study programs belonging to the given USK faculty code.
 */
export function listProdiByFaculty(
  facultyCode: string,
): readonly UskProdiOption[] {
  const normalized = facultyCode.trim().toLowerCase();
  if (normalized.length === 0) {
    return [];
  }
  return USK_PRODI_LIST.filter(
    (item) => item.facultyCode.toLowerCase() === normalized,
  );
}

/**
 * Search USK study programs by token match across prodi name, code, and faculty.
 */
export function searchProdi(
  query: string,
  jenjang?: JenjangStudi,
): readonly UskProdiOption[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0);

  return USK_PRODI_LIST.filter((item) => {
    if (jenjang && item.jenjang !== jenjang) {
      return false;
    }
    if (tokens.length === 0) {
      return true;
    }
    const haystack = `${item.code} ${item.name} ${item.facultyCode} ${item.facultyName}`.toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}
