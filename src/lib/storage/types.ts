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
