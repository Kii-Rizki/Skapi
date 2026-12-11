/// <reference types="@cloudflare/workers-types" />

interface CloudflareEnv {
  DB: D1Database;
  PROOFS_BUCKET: R2Bucket;
  ADMIN_EMAILS?: string;
}
