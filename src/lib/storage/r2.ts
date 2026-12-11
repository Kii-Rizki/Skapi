import {
  assertSafeStorageKey,
  type StorageAdapter,
  type StorageObject,
  type StoragePutInput,
} from "./types";

/**
 * StorageAdapter backed by a Cloudflare R2 bucket binding.
 */
export class R2StorageAdapter implements StorageAdapter {
  readonly provider = "r2" as const;

  constructor(private readonly bucket: R2Bucket) {}

  async put(input: StoragePutInput): Promise<void> {
    assertSafeStorageKey(input.key);
    await this.bucket.put(input.key, input.body, {
      httpMetadata: { contentType: input.contentType },
      customMetadata: input.customMetadata,
    });
  }

  async get(key: string): Promise<StorageObject | null> {
    assertSafeStorageKey(key);
    const obj = await this.bucket.get(key);
    if (!obj) {
      return null;
    }

    const body = new Uint8Array(await obj.arrayBuffer());
    return {
      body,
      contentType: obj.httpMetadata?.contentType ?? "application/pdf",
      size: obj.size,
    };
  }

  async delete(key: string): Promise<void> {
    assertSafeStorageKey(key);
    await this.bucket.delete(key);
  }
}
