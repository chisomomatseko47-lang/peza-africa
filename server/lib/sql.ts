import type { SQL } from "drizzle-orm";

/** Anything with drizzle's execute(): the app db, a transaction, or a test db. */
export type Db = { execute: (q: SQL) => Promise<unknown> };

/** Run raw SQL and return its rows (postgres-js returns an array, PGlite returns { rows }). */
export async function rows<T>(db: Db, q: SQL): Promise<T[]> {
  const r = (await db.execute(q)) as unknown;
  return (Array.isArray(r) ? r : (r as { rows?: T[] }).rows ?? []) as T[];
}
export async function one<T>(db: Db, q: SQL): Promise<T | undefined> { return (await rows<T>(db, q))[0]; }

/** Escape a value for use inside ILIKE '%…%'. */
export const likeEscape = (s: string) => `%${s.replace(/[%_\\]/g, "\\$&")}%`;
