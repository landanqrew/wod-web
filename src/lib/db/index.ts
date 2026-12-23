import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

/**
 * One pool per process. Next dev reloads modules, so cache it on globalThis to
 * avoid exhausting connections. Swapping local Postgres for a hosted one (Neon,
 * Supabase, …) is a `DATABASE_URL` change only — the `pg` driver speaks to all.
 * In production use the provider's *pooled* URL: each serverless instance keeps
 * its own small pool, and the provider's pooler multiplexes them.
 */
const globalForDb = globalThis as unknown as { pool?: Pool };

function connectionString(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (see .env.example)");
  return url;
}

/** Hosted providers require TLS; local Docker (localhost) does not. */
function needsTls(url: string): boolean {
  if (url.includes("sslmode=disable")) return false;
  if (url.includes("sslmode=require")) return true;
  const host = new URL(url).hostname;
  return host !== "localhost" && host !== "127.0.0.1";
}

export const pool =
  globalForDb.pool ??
  new Pool({
    connectionString: connectionString(),
    ssl: needsTls(connectionString()) ? { rejectUnauthorized: false } : undefined,
    max: process.env.VERCEL ? 5 : 10,
    idleTimeoutMillis: 10_000,
  });

if (process.env.NODE_ENV !== "production") globalForDb.pool = pool;

export const db = drizzle(pool, { schema });
export { schema };
