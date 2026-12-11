/// <reference types="@cloudflare/workers-types" />

interface CloudflareEnv {
  DB: D1Database;
  PROOFS_BUCKET: R2Bucket;
  ADMIN_EMAILS?: string;
  ADMIN_CONTACT_INFO?: string;
  STORAGE_PROVIDER?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_BUCKET?: string;
}
