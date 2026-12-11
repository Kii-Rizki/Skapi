"use client";

import { useEffect, useState } from "react";
import type { ClientAutocompleteSuggestion } from "@/lib/activity-forms";

interface AutocompleteTextFieldProps {
  id: string;
  label: string;
  field: "namaKegiatan" | "lokasi";
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  multiline?: boolean;
  placeholder?: string;
  hint?: string;
  disabled?: boolean;
  showCharCount?: boolean;
}

export function AutocompleteTextField({
  id,
  label,
  field,
  value,
  onChange,
  maxLength,
  multiline = false,
  placeholder,
  hint,
  disabled = false,
  showCharCount = false,
}: AutocompleteTextFieldProps) {
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<ClientAutocompleteSuggestion[]>(
    [],
  );

  useEffect(() => {
    if (!focused || disabled) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          field,
          q: value.trim(),
          limit: "5",
        });
        const response = await fetch(`/api/autocomplete?${params.toString()}`, {
          method: "GET",
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (!response.ok) {
          return;
        }
        const data = (await response.json()) as {
          suggestions?: ClientAutocompleteSuggestion[];
        };
        if (!controller.signal.aborted) {
          setSuggestions(data.suggestions ?? []);
        }
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") {
          return;
        }
      }
    }, 200);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [disabled, field, focused, value]);

  const visibleSuggestions = suggestions.filter(
    (item) => item.value.toLowerCase() !== value.trim().toLowerCase(),
  );

  return (
    <div className="field-group">
      <label htmlFor={id} className="field-label">
        {label}
      </label>

      {multiline ? (
        <textarea
          id={id}
          className="input"
          rows={3}
          maxLength={maxLength}
          placeholder={placeholder}
          disabled={disabled}
          value={value}
          onFocus={() => setFocused(true)}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          id={id}
          type="text"
          className="input"
          maxLength={maxLength}
          placeholder={placeholder}
          disabled={disabled}
          value={value}
          onFocus={() => setFocused(true)}
          onChange={(event) => onChange(event.target.value)}
        />
      )}

      {hint && <span className="field-hint">{hint}</span>}

      {showCharCount && (
        <span className="char-counter">
          {value.length} / {maxLength} karakter
        </span>
      )}

      {focused && visibleSuggestions.length > 0 && (
        <div
          className="autocomplete-list"
          role="group"
          aria-label={`Saran ${label}`}
        >
          {visibleSuggestions.map((suggestion) => (
            <button
              key={`${suggestion.field}-${suggestion.value}`}
              type="button"
              className="autocomplete-item"
              disabled={disabled}
              onClick={() => {
                onChange(suggestion.value);
                setSuggestions([]);
                setFocused(false);
              }}
            >
              {suggestion.value}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
