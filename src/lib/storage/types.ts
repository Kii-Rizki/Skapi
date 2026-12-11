export type StorageProviderName = "r2" | "supabase";

export interface StoragePutInput {
  key: string;
  body: Uint8Array;
  contentType: string;
  customMetadata?: Record<string, string>;
}

export interface StorageObject {
  body: Uint8Array;
  contentType: string;
  size: number;
}

export interface StorageAdapter {
  readonly provider: StorageProviderName;
  put(input: StoragePutInput): Promise<void>;
  get(key: string): Promise<StorageObject | null>;
  delete(key: string): Promise<void>;
}

/**
 * Guard storage adapters against empty, backslash, control-char, or path-traversal keys.
 */
export function assertSafeStorageKey(key: string): void {
  if (typeof key !== "string" || key.length === 0) {
    throw new Error("Invalid storage key: key must not be empty");
  }
  if (key.startsWith("/") || key.endsWith("/")) {
    throw new Error("Invalid storage key: key must not start or end with '/'");
  }
  if (key.includes("\\")) {
    throw new Error("Invalid storage key: key must not contain '\\'");
  }
  if (/[\u0000-\u001f\u007f]/.test(key)) {
    throw new Error(
      "Invalid storage key: key must not contain control characters"
    );
  }
  const segments = key.split("/");
  for (const segment of segments) {
    if (segment === "" || segment === "." || segment === "..") {
      throw new Error(
        `Invalid storage key: forbidden path segment "${segment}"`
      );
    }
  }
}
