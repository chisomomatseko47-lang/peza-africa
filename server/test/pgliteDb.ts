// Test-only: a real Postgres (PGlite, in-process WASM) with every PEZA
// migration applied, wrapped in the same Drizzle API the app uses.
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import fs from "node:fs";
import path from "node:path";
import * as schema from "../../db/schema.js";

export async function createTestDb() {
  const client = new PGlite();
  // Supabase provides these; a plain Postgres doesn't.
  await client.exec(`create schema if not exists auth; create table if not exists auth.users (id uuid primary key);
    do $$ begin create role anon; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
    do $$ begin create role service_role; exception when duplicate_object then null; end $$;`);
  const dir = path.resolve(import.meta.dirname, "../../db/migrations");
  const failed: { file: string; error: string }[] = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    try { await client.exec(fs.readFileSync(path.join(dir, f), "utf8")); }
    catch (e) { failed.push({ file: f, error: e instanceof Error ? e.message : String(e) }); }
  }
  const db = drizzle(client, { schema });
  return { client, db, failed };
}
