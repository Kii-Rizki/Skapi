import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

/**
 * Create a typed Drizzle ORM client over a Cloudflare D1 binding.
 */
export function createDb(d1: D1Database) {
  return drizzle(d1, { schema });
}

export type AppDatabase = ReturnType<typeof createDb>;

/**
 * Resolve both the Drizzle D1 database handle and Cloudflare worker env bindings.
 */
export async function getDbAndEnv(): Promise<{
  db: AppDatabase;
  env: CloudflareEnv;
}> {
  const { env } = await getCloudflareContext({ async: true });
  return {
    db: createDb(env.DB),
    env,
  };
}

/**
 * Resolve the Drizzle D1 database handle for the active Cloudflare request context.
 */
export async function getDb(): Promise<AppDatabase> {
  const { db } = await getDbAndEnv();
  return db;
}
