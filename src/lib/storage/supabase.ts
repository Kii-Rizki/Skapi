import {
  assertSafeStorageKey,
  type StorageAdapter,
  type StorageObject,
  type StoragePutInput,
} from "./types";

export interface SupabaseStorageConfig {
  url: string;
  serviceRoleKey: string;
  bucket: string;
  fetchFn?: typeof fetch;
}

function encodeObjectKey(key: string): string {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

/**
 * StorageAdapter backed by the Supabase Storage REST API.
 */
export class SupabaseStorageAdapter implements StorageAdapter {
  readonly provider = "supabase" as const;
  private readonly baseUrl: string;
  private readonly serviceRoleKey: string;
  private readonly encodedBucket: string;
  private readonly fetchFn: typeof fetch;

  constructor(config: SupabaseStorageConfig) {
    const trimmedBucket = config.bucket.trim();
    if (
      trimmedBucket.length === 0 ||
      trimmedBucket.includes("/") ||
      trimmedBucket.includes("\\") ||
      trimmedBucket.includes(".") ||
      /[\u0000-\u001f\u007f]/.test(trimmedBucket)
    ) {
      throw new Error("Invalid Supabase storage bucket name");
    }
    this.baseUrl = config.url.trim().replace(/\/+$/, "");
    this.serviceRoleKey = config.serviceRoleKey.trim();
    this.encodedBucket = encodeURIComponent(trimmedBucket);
    this.fetchFn = config.fetchFn ?? fetch;
  }

  private buildObjectUrl(key: string): string {
    assertSafeStorageKey(key);
    return `${this.baseUrl}/storage/v1/object/${this.encodedBucket}/${encodeObjectKey(key)}`;
  }

  private authHeaders(extra?: Record<string, string>): Record<string, string> {
    return {
      Authorization: `Bearer ${this.serviceRoleKey}`,
      apikey: this.serviceRoleKey,
      ...extra,
    };
  }

  async put(input: StoragePutInput): Promise<void> {
    const body = input.body.buffer.slice(
      input.body.byteOffset,
      input.body.byteOffset + input.body.byteLength
    ) as ArrayBuffer;

    const res = await this.fetchFn(this.buildObjectUrl(input.key), {
      method: "POST",
      headers: this.authHeaders({
        "Content-Type": input.contentType,
        "x-upsert": "true",
      }),
      body,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => res.statusText);
      throw new Error(
        `Supabase storage put failed (${res.status}): ${detail || res.statusText}`
      );
    }
  }

  async get(key: string): Promise<StorageObject | null> {
    const res = await this.fetchFn(this.buildObjectUrl(key), {
      method: "GET",
      headers: this.authHeaders(),
    });

    if (res.status === 404) {
      return null;
    }

    if (!res.ok) {
      const detail = await res.text().catch(() => res.statusText);
      throw new Error(
        `Supabase storage get failed (${res.status}): ${detail || res.statusText}`
      );
    }

    const buf = await res.arrayBuffer();
    return {
      body: new Uint8Array(buf),
      contentType: res.headers.get("content-type") ?? "application/pdf",
      size: buf.byteLength,
    };
  }

  async delete(key: string): Promise<void> {
    const res = await this.fetchFn(this.buildObjectUrl(key), {
      method: "DELETE",
      headers: this.authHeaders(),
    });

    if (res.ok || res.status === 404) {
      return;
    }

    const detail = await res.text().catch(() => res.statusText);
    throw new Error(
      `Supabase storage delete failed (${res.status}): ${detail || res.statusText}`
    );
  }
}
