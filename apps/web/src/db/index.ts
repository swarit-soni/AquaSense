import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type AquaSenseDb = NodePgDatabase<typeof schema>;

declare global {
  var __aquasensePool: Pool | undefined;
  var __aquasenseDb: AquaSenseDb | undefined;
}

/**
 * Returns true when a Postgres connection string is configured via `DATABASE_URL`.
 * Modules can check this to switch cleanly between Postgres and in-memory repositories
 * during unit tests or zero-config local previews.
 */
export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

/**
 * Lazily initializes and caches a singleton PostgreSQL connection pool.
 */
export function getPool(): Pool {
  if (!isDatabaseConfigured()) {
    throw new Error(
      "DATABASE_URL is not configured. Set DATABASE_URL to connect to PostgreSQL or use an in-memory repository in tests.",
    );
  }
  if (!globalThis.__aquasensePool) {
    const connectionString = process.env.DATABASE_URL!;
    const needsSsl =
      connectionString.includes("supabase.co") ||
      connectionString.includes("supabase.com") ||
      connectionString.includes("sslmode=require");
    globalThis.__aquasensePool = new Pool({
      connectionString,
      max: Number(process.env.PG_POOL_MAX ?? 5),
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 10_000,
      ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    });
  }
  return globalThis.__aquasensePool;
}

/**
 * Lazily initializes and returns the typed Drizzle ORM client backed by PostgreSQL.
 */
export function getDb(): AquaSenseDb {
  if (!globalThis.__aquasenseDb) {
    globalThis.__aquasenseDb = drizzle(getPool(), { schema });
  }
  return globalThis.__aquasenseDb;
}

/**
 * Lightweight connectivity check for `/api/health`.
 */
export async function checkDatabaseHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  latencyMs?: number;
  error?: string;
}> {
  if (!isDatabaseConfigured()) {
    return { configured: false, connected: false };
  }
  const startedAt = Date.now();
  try {
    const pool = getPool();
    await pool.query("SELECT 1");
    return {
      configured: true,
      connected: true,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      latencyMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : "Database ping failed",
    };
  }
}

export * from "./schema";
