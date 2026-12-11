import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const esbuild = require("esbuild");

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "skpi-verify-"));

try {
  const entryPath = path.join(tempDir, "entry.ts");
  const outPath = path.join(tempDir, "bundle.cjs");

  fs.writeFileSync(
    entryPath,
    [
      `export * from ${JSON.stringify(path.join(repoRoot, "src/domain/skpi/catalog.ts"))};`,
      `export * from ${JSON.stringify(path.join(repoRoot, "src/domain/skpi/calculator.ts"))};`,
    ].join("\n"),
    "utf8",
  );

  await esbuild.build({
    entryPoints: [entryPath],
    bundle: true,
    platform: "node",
    format: "cjs",
    outfile: outPath,
    logLevel: "silent",
  });

  const domain = require(outPath);

  const rawJsonText = fs
    .readFileSync(path.join(repoRoot, "skpi-kemungkinan.json"), "utf8")
    .replace(/^\uFEFF/, "");
  const raw = JSON.parse(rawJsonText);

  assert.equal(domain.WAJIB_ITEMS.length, 3, "Expected 3 Wajib items");
  assert.equal(domain.PILIHAN_ITEMS.length, 307, "Expected 307 Pilihan items");
  assert.equal(domain.ALL_CATALOG_ITEMS.length, 310, "Expected 310 total items");
  assert.equal(domain.CATALOG_BY_KEY.size, 310, "Expected 310 unique catalog keys");

  let missingPaths = 0;
  let weightMismatches = 0;
  let checkedPaths = 0;

  for (const w of raw.wajib.item) {
    checkedPaths++;
    const key = domain.buildWajibKey(w.kegiatan_id);
    const loaded = domain.getCatalogItemByKey(key);
    if (!loaded) {
      missingPaths++;
      continue;
    }
    if (loaded.bobot !== w.bobot) {
      weightMismatches++;
    }
    assert.equal(loaded.kegiatan, w.kegiatan);
    assert.equal(loaded.partisipasi, w.partisipasi);
    assert.equal(loaded.berkas, w.berkas);
  }

  for (const b of raw.pilihan.bidang) {
    for (const k of b.kegiatan) {
      for (const t of k.tingkat) {
        for (const p of t.partisipasi) {
          checkedPaths++;
          const key = domain.buildPilihanKey(
            b.bidang_id,
            k.kegiatan_id,
            t.tingkat_id,
            p.partisipasi_id,
          );
          const loaded = domain.getCatalogItemByKey(key);
          if (!loaded) {
            missingPaths++;
            continue;
          }
          if (loaded.bobot !== p.bobot) {
            weightMismatches++;
          }
          assert.equal(loaded.bidang, b.bidang);
          assert.equal(loaded.kegiatan, k.kegiatan);
          assert.equal(loaded.tingkat, t.tingkat);
          assert.equal(loaded.partisipasi, p.partisipasi);
        }
      }
    }
  }

  assert.equal(checkedPaths, 310, "Expected 310 checked raw paths");
  assert.equal(missingPaths, 0, "Expected 0 missing paths");
  assert.equal(weightMismatches, 0, "Expected 0 weight mismatches");

  const dupRows = domain.listPartisipasiByTingkat(4, 9, 1);
  const ketua237 = dupRows.find((r) => r.partisipasiId === 237);
  const ketua252 = dupRows.find((r) => r.partisipasiId === 252);
  assert.ok(ketua237 && ketua252, "Both Ketua 237 and 252 must exist");
  assert.notEqual(ketua237.key, ketua252.key, "Duplicate Ketua keys must be distinct");
  assert.equal(ketua237.bobot, 70);
  assert.equal(ketua252.bobot, 70);

  // 7-iteration benchmark over 1,000 entries
  const statuses = ["verified", "pending", "simulation", "rejected"];
  const allItems = domain.ALL_CATALOG_ITEMS;
  const entries = [];
  let expectedVerifiedTotal = 0;
  let expectedRawPendingHalfTotal = 0;
  let expectedSimulationTotal = 0;

  for (let i = 0; i < 1000; i++) {
    const item = allItems[i % allItems.length];
    const status = statuses[i % statuses.length];
    entries.push({
      catalogKey: item.key,
      status,
      semesterIndex: (i % 8) + 1,
    });
    if (status === "verified") {
      expectedVerifiedTotal += item.bobot;
      expectedSimulationTotal += item.bobot;
    } else if (status === "pending") {
      expectedRawPendingHalfTotal += Math.floor(item.bobot * 0.5);
      expectedSimulationTotal += item.bobot;
    } else if (status === "simulation") {
      expectedSimulationTotal += item.bobot;
    }
  }

  const expectedLeaderboardTotal =
    expectedVerifiedTotal +
    Math.min(
      expectedRawPendingHalfTotal,
      domain.MAX_ACTIVE_PENDING_LEADERBOARD_POINTS,
    );

  const timesMs = [];
  let errors = 0;

  for (let run = 0; run < 7; run++) {
    const start = performance.now();
    const summary = domain.summarizeStudentSkk(entries, {
      jenjang: "S1",
      currentSemesterIndex: 8,
    });
    const elapsed = performance.now() - start;
    timesMs.push(elapsed);

    if (
      summary.scoredEntries.length !== 1000 ||
      summary.leaderboardTotal !== expectedLeaderboardTotal ||
      summary.simulationTotal !== expectedSimulationTotal
    ) {
      errors++;
    }
  }

  assert.equal(errors, 0, "Expected 0 benchmark accuracy errors");

  const sorted = [...timesMs].sort((a, b) => a - b);
  const min = sorted[0];
  const median = sorted[Math.floor(sorted.length / 2)];
  const max = sorted[sorted.length - 1];

  console.log(
    `SKPI catalog verified: ${domain.WAJIB_ITEMS.length} Wajib, ${domain.PILIHAN_ITEMS.length} Pilihan, ${domain.ALL_CATALOG_ITEMS.length} total, 0 missing paths, 0 weight mismatches, Ketua 237 (${ketua237.key}) != 252 (${ketua252.key}).`,
  );
  console.log(
    `Benchmark (7 runs, 1,000 entries, 0 errors): min=${min.toFixed(3)}ms median=${median.toFixed(3)}ms max=${max.toFixed(3)}ms`,
  );

  assert.ok(median < 50 && max < 50, "Benchmark exceeded 50ms threshold");
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
