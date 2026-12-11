"use client";

import { useEffect, useMemo, useState } from "react";
import {
  WAJIB_ITEMS,
  getCatalogItemByKey,
  getSignerRequirement,
  listBidang,
  listKegiatanByBidang,
  listPartisipasiByTingkat,
  listTingkatByKegiatan,
} from "@/domain/skpi/catalog";
import type { CatalogItem, KategoriSkpi } from "@/domain/skpi/types";
import {
  OFFICIAL_TAHUN_SERTIFIKAT_OPTIONS,
  type RubricSelectionState,
  createRubricStateFromKey,
  filterRubricQuickSearch,
  formatCatalogSearchLabel,
  formatPartisipasiOptionLabel,
  selectPilihanBidang,
  selectPilihanKegiatan,
  selectPilihanPartisipasi,
  selectPilihanTingkat,
  selectRubricKategori,
  selectWajibKegiatan,
} from "@/lib/activity-forms";

interface RubricPickerProps {
  value: string;
  onChange: (catalogKey: string, item: CatalogItem | null) => void;
  tahunAjaran: number;
  onTahunAjaranChange: (tahunAjaran: number) => void;
  idPrefix?: string;
  disabled?: boolean;
}

export function RubricPicker({
  value,
  onChange,
  tahunAjaran,
  onTahunAjaranChange,
  idPrefix = "rubric",
  disabled = false,
}: RubricPickerProps) {
  const [selection, setSelection] = useState<RubricSelectionState>(() =>
    createRubricStateFromKey(value),
  );
  const [quickQuery, setQuickQuery] = useState("");

  useEffect(() => {
    if (value !== selection.catalogKey) {
      setSelection(createRubricStateFromKey(value));
    }
  }, [value, selection.catalogKey]);

  const bidangOptions = useMemo(() => listBidang(), []);

  const kegiatanOptions = useMemo(
    () =>
      selection.bidangId !== null
        ? listKegiatanByBidang(selection.bidangId)
        : [],
    [selection.bidangId],
  );

  const tingkatOptions = useMemo(
    () =>
      selection.bidangId !== null && selection.kegiatanId !== null
        ? listTingkatByKegiatan(selection.bidangId, selection.kegiatanId)
        : [],
    [selection.bidangId, selection.kegiatanId],
  );

  const partisipasiOptions = useMemo(
    () =>
      selection.bidangId !== null &&
      selection.kegiatanId !== null &&
      selection.tingkatId !== null
        ? listPartisipasiByTingkat(
            selection.bidangId,
            selection.kegiatanId,
            selection.tingkatId,
          )
        : [],
    [selection.bidangId, selection.kegiatanId, selection.tingkatId],
  );

  const quickResults = useMemo(() => {
    if (quickQuery.trim().length === 0) {
      return [];
    }
    return filterRubricQuickSearch(quickQuery, 12);
  }, [quickQuery]);

  const selectedItem = useMemo(
    () =>
      selection.catalogKey ? (getCatalogItemByKey(selection.catalogKey) ?? null) : null,
    [selection.catalogKey],
  );

  const signerSummary = useMemo(() => {
    if (!selectedItem) {
      return null;
    }
    if (selectedItem.kategori === "wajib") {
      return selectedItem.kegiatanId === 2
        ? getSignerRequirement("Fakultas") ?? null
        : getSignerRequirement("Universitas") ?? null;
    }
    return getSignerRequirement(selectedItem.tingkat) ?? null;
  }, [selectedItem]);

  const tahunOptions = useMemo(() => {
    const options: number[] = [...OFFICIAL_TAHUN_SERTIFIKAT_OPTIONS];
    if (!options.includes(tahunAjaran)) {
      options.unshift(tahunAjaran);
    }
    return options;
  }, [tahunAjaran]);

  function commitSelection(next: RubricSelectionState) {
    setSelection(next);
    const item = next.catalogKey
      ? (getCatalogItemByKey(next.catalogKey) ?? null)
      : null;
    onChange(next.catalogKey, item);
  }

  function handleQuickPick(item: CatalogItem) {
    const next = createRubricStateFromKey(item.key);
    setSelection(next);
    setQuickQuery("");
    onChange(item.key, item);
  }

  return (
    <div className="rubric-box stack-md">
      <div className="field-group">
        <label htmlFor={`${idPrefix}-quick-search`} className="field-label">
          Cari Cepat Rubrik SKPI
        </label>
        <input
          id={`${idPrefix}-quick-search`}
          type="search"
          className="input"
          disabled={disabled}
          placeholder="Cari cepat kegiatan/tingkat/partisipasi atau ID 237/252"
          value={quickQuery}
          onChange={(event) => setQuickQuery(event.target.value)}
        />
        <span className="field-hint">
          Ketik kata kunci (mis. &ldquo;juara nasional&rdquo;, &ldquo;pakarmaru&rdquo;,
          atau &ldquo;252&rdquo;) untuk mengisi dropdown otomatis.
        </span>

        {quickQuery.trim().length > 0 && (
          <div
            role="listbox"
            aria-label="Hasil pencarian cepat rubrik SKPI"
            className="rubric-search-list"
          >
            {quickResults.length === 0 ? (
              <p className="muted">Tidak ada item katalog yang cocok.</p>
            ) : (
              quickResults.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="option"
                  aria-selected={selection.catalogKey === item.key}
                  data-catalog-key={item.key}
                  className="prodi-option"
                  disabled={disabled}
                  onClick={() => handleQuickPick(item)}
                >
                  {formatCatalogSearchLabel(item)}
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div className="two-col-grid">
        <div className="field-group">
          <label htmlFor={`${idPrefix}-kategori`} className="field-label">
            Kategori SKPI
          </label>
          <select
            id={`${idPrefix}-kategori`}
            className="input"
            disabled={disabled}
            value={selection.kategori}
            onChange={(event) =>
              commitSelection(
                selectRubricKategori(
                  selection,
                  event.target.value as KategoriSkpi,
                ),
              )
            }
          >
            <option value="pilihan">Pilihan</option>
            <option value="wajib">Wajib</option>
          </select>
        </div>

        <div className="field-group">
          <label htmlFor={`${idPrefix}-tahun`} className="field-label">
            Tahun Sertifikat
          </label>
          <select
            id={`${idPrefix}-tahun`}
            className="input"
            disabled={disabled}
            value={tahunAjaran}
            onChange={(event) =>
              onTahunAjaranChange(Number(event.target.value))
            }
          >
            {tahunOptions.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </div>
      </div>

      {selection.kategori === "wajib" ? (
        <div className="field-group">
          <label htmlFor={`${idPrefix}-wajib-kegiatan`} className="field-label">
            Kegiatan Wajib
          </label>
          <select
            id={`${idPrefix}-wajib-kegiatan`}
            className="input"
            disabled={disabled}
            value={selection.wajibKegiatanId ?? ""}
            onChange={(event) => {
              const raw = event.target.value;
              commitSelection(
                selectWajibKegiatan(raw ? Number(raw) : null),
              );
            }}
          >
            <option value="">-- Pilih Kegiatan Wajib --</option>
            {WAJIB_ITEMS.map((item) => (
              <option key={item.key} value={item.kegiatanId}>
                {item.kegiatan} ({item.partisipasi}) - {item.bobot} SKK
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="stack-md">
          <div className="field-group">
            <label htmlFor={`${idPrefix}-bidang`} className="field-label">
              Kegiatan Bidang
            </label>
            <select
              id={`${idPrefix}-bidang`}
              className="input"
              disabled={disabled}
              value={selection.bidangId ?? ""}
              onChange={(event) => {
                const raw = event.target.value;
                commitSelection(
                  selectPilihanBidang(raw ? Number(raw) : null),
                );
              }}
            >
              <option value="">-- Pilih Bidang --</option>
              {bidangOptions.map((bidang) => (
                <option key={bidang.bidangId} value={bidang.bidangId}>
                  {bidang.bidangId}. {bidang.bidang}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label htmlFor={`${idPrefix}-kegiatan`} className="field-label">
              Kegiatan
            </label>
            <select
              id={`${idPrefix}-kegiatan`}
              className="input"
              disabled={disabled || selection.bidangId === null}
              value={selection.kegiatanId ?? ""}
              onChange={(event) => {
                const raw = event.target.value;
                commitSelection(
                  selectPilihanKegiatan(
                    selection,
                    raw ? Number(raw) : null,
                  ),
                );
              }}
            >
              <option value="">-- Pilih Kegiatan --</option>
              {kegiatanOptions.map((kegiatan) => (
                <option key={kegiatan.kegiatanId} value={kegiatan.kegiatanId}>
                  {kegiatan.kegiatan}
                </option>
              ))}
            </select>
          </div>

          <div className="two-col-grid">
            <div className="field-group">
              <label htmlFor={`${idPrefix}-tingkat`} className="field-label">
                Tingkat
              </label>
              <select
                id={`${idPrefix}-tingkat`}
                className="input"
                disabled={disabled || selection.kegiatanId === null}
                value={selection.tingkatId ?? ""}
                onChange={(event) => {
                  const raw = event.target.value;
                  commitSelection(
                    selectPilihanTingkat(
                      selection,
                      raw ? Number(raw) : null,
                    ),
                  );
                }}
              >
                <option value="">-- Pilih Tingkat --</option>
                {tingkatOptions.map((tingkat) => (
                  <option key={tingkat.tingkatId} value={tingkat.tingkatId}>
                    {tingkat.tingkat}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label
                htmlFor={`${idPrefix}-partisipasi`}
                className="field-label"
              >
                Partisipasi/Prestasi/Jabatan
              </label>
              <select
                id={`${idPrefix}-partisipasi`}
                className="input"
                disabled={disabled || selection.tingkatId === null}
                value={selection.catalogKey}
                onChange={(event) =>
                  commitSelection(
                    selectPilihanPartisipasi(selection, event.target.value),
                  )
                }
              >
                <option value="">-- Pilih Partisipasi --</option>
                {partisipasiOptions.map((item) => (
                  <option key={item.key} value={item.key}>
                    {formatPartisipasiOptionLabel(item, partisipasiOptions)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {selectedItem && (
        <div className="rubric-summary stack-sm" aria-live="polite">
          <div className="actions-row">
            <span className="selected-badge">
              Bobot: {selectedItem.bobot} SKK (50% saat pending:{" "}
              {Math.floor(selectedItem.bobot * 0.5)} SKK)
            </span>
            <span className="preview-chip">
              Berkas: {selectedItem.berkas}
            </span>
          </div>
          {signerSummary ? (
            <p className="field-hint">
              <strong>Penandatangan Tabel 2.1 ({signerSummary.tingkatLabel}):</strong>{" "}
              {signerSummary.penandatangan}. {signerSummary.kriteria}
            </p>
          ) : (
            <p className="field-hint">
              <strong>Ketentuan bukti:</strong> Lampirkan dokumen resmi sesuai
              jenis kegiatan (jurnal terbit, sertifikat HKI, atau surat tugas/SK).
            </p>
          )}
        </div>
      )}
    </div>
  );
}
