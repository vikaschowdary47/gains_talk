import "server-only";
import postgres from "postgres";

/**
 * The one connection to the GainsTalk database (Supabase Postgres).
 *
 * DATABASE_URL comes from Supabase -> Connect -> "Transaction pooler"
 * (port 6543). It holds the database password, so it lives only in Vercel's
 * environment variables and .env.local, never in code or chat.
 */

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;

const globalForDb = globalThis as unknown as { gainstalkSql?: Sql };

export function databaseUrl(): string {
  return process.env.DATABASE_URL?.trim() ?? "";
}

export function db(): Sql {
  if (globalForDb.gainstalkSql) return globalForDb.gainstalkSql;
  const url = databaseUrl();
  if (!url) {
    throw new Error("DATABASE_URL is not set. Add your Supabase connection string to the environment (see SETUP.md).");
  }
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url) || url.includes("host=/");
  globalForDb.gainstalkSql = postgres(url, {
    // The Supabase transaction pooler doesn't support prepared statements.
    prepare: false,
    // Serverless functions are short-lived: keep the pool small and let idle connections go.
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
    ssl: local ? false : "require",
    onnotice: () => {},
  });
  return globalForDb.gainstalkSql;
}
