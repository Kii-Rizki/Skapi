"use client";

import { useState, type ChangeEvent, type DragEvent } from "react";
import {
  CLIENT_MAX_FILES_PER_UPLOAD,
  formatBytesReadable,
  validateClientPdfBatch,
} from "@/lib/activity-forms";

interface BulkUploadZoneProps {
  files: File[];
  onFilesChange: (files: File[]) => void;
  id?: string;
  label?: string;
  helperText?: string;
  maxFiles?: number;
  disabled?: boolean;
}

export function BulkUploadZone({
  files,
  onFilesChange,
  id = "pdf-upload-input",
  label = "Berkas PDF Bukti (maks. 1 MB per file)",
  helperText = "Hanya file .pdf (maksimal 1 MB per berkas, maksimal 20 file sekaligus).",
  maxFiles = CLIENT_MAX_FILES_PER_UPLOAD,
  disabled = false,
}: BulkUploadZoneProps) {
  const [dragging, setDragging] = useState(false);
  const [rejectionErrors, setRejectionErrors] = useState<string[]>([]);

  function handleIncomingFiles(incomingList: FileList | null) {
    if (!incomingList || incomingList.length === 0) {
      return;
    }

    const incoming = Array.from(incomingList);
    const { validFiles, errors } = validateClientPdfBatch(
      incoming,
      files.length,
      maxFiles,
    );
    setRejectionErrors(errors);

    if (validFiles.length > 0) {
      onFilesChange([...files, ...validFiles]);
    }
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    handleIncomingFiles(event.target.files);
    event.target.value = "";
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!disabled) {
      setDragging(true);
    }
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (disabled) {
      return;
    }
    handleIncomingFiles(event.dataTransfer.files);
  }

  function handleRemoveFile(indexToRemove: number) {
    setRejectionErrors([]);
    onFilesChange(files.filter((_, index) => index !== indexToRemove));
  }

  return (
    <div className="field-group">
      <label htmlFor={id} className="field-label">
        {label}
      </label>

      <div
        className={`upload-dropzone ${dragging ? "upload-dropzone-active" : ""}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <input
          id={id}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          disabled={disabled}
          className="input"
          onChange={handleInputChange}
        />
        <span className="field-hint">{helperText}</span>
      </div>

      {rejectionErrors.length > 0 && (
        <div role="alert" className="alert-error">
          {rejectionErrors.join(" ")}
        </div>
      )}

      {files.length > 0 && (
        <ul className="file-queue-list" aria-label="Daftar berkas PDF siap unggah">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${file.size}-${index}`}
              className="file-queue-item"
            >
              <div className="file-queue-meta">
                <span className="file-queue-name">{file.name}</span>
                <span className="field-hint">
                  {formatBytesReadable(file.size)}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-danger-outline"
                disabled={disabled}
                aria-label={`Hapus ${file.name}`}
                onClick={() => handleRemoveFile(index)}
              >
                Hapus
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
