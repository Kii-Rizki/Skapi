import { R2StorageAdapter } from "./r2";
import { SupabaseStorageAdapter, type SupabaseStorageConfig } from "./supabase";
import type {
  StorageAdapter,
  StorageObject,
  StorageProviderName,
  StoragePutInput,
} from "./types";

export type {
  StorageAdapter,
  StorageObject,
  StorageProviderName,
  StoragePutInput,
  SupabaseStorageConfig,
};
export { R2StorageAdapter, SupabaseStorageAdapter };
export { assertSafeStorageKey } from "./types";

const DEFAULT_SUPABASE_BUCKET = "skapi-proofs";

/**
 * Instantiate the configured StorageAdapter from Cloudflare Worker env bindings.
 */
export function createStorageAdapter(
  env: Partial<CloudflareEnv>,
  fetchFn?: typeof fetch
): StorageAdapter {
  const provider = (env.STORAGE_PROVIDER ?? "r2").trim().toLowerCase();

  if (provider === "r2") {
    if (!env.PROOFS_BUCKET) {
      throw new Error("Missing PROOFS_BUCKET binding for r2 storage provider");
    }
    return new R2StorageAdapter(env.PROOFS_BUCKET);
  }

  if (provider === "supabase") {
    const url = env.SUPABASE_URL?.trim();
    const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!url || !serviceRoleKey) {
      throw new Error(
        "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for supabase storage provider"
      );
    }
    const bucket = env.SUPABASE_BUCKET?.trim() || DEFAULT_SUPABASE_BUCKET;
    return new SupabaseStorageAdapter({
      url,
      serviceRoleKey,
      bucket,
      fetchFn,
    });
  }

  throw new Error(`Unsupported STORAGE_PROVIDER: ${provider}`);
}
