import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";

const connectionString = process.env.DATABASE_URL || "postgres://preview:preview@localhost:5432/preview";

if (!process.env.DATABASE_URL) {
  // eslint-disable-next-line no-console
  console.warn("DATABASE_URL is missing; database-backed actions are disabled in preview.");
}

// `prepare: false` is required when using Supabase's connection pooler (pgbouncer / port 6543).
// Supabase rejects unencrypted connections; a local Postgres usually has no TLS.
const isLocal = /@(localhost|127.0.0.1)[:/]/.test(connectionString);
const client = postgres(connectionString, { prepare: false, ssl: isLocal ? false : "require" });

export const db = drizzle(client, { schema });
export * as schema from "./schema.js";
