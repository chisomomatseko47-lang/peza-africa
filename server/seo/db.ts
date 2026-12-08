import { sql, type SQL } from "drizzle-orm";

export type Db = { execute: (q: SQL) => Promise<unknown> };

export async function rows<T>(db: Db, q: SQL): Promise<T[]> {
  return (await db.execute(q)) as unknown as T[];
}

/** True when Postgres says a table doesn't exist yet (migration 0021 not applied). */
export function isMissingTable(e: unknown): boolean {
  for (let cur: unknown = e, i = 0; cur && i < 4; i++) {
    const c = cur as { code?: string; message?: string; cause?: unknown };
    if (c.code === "42P01" || /relation "[^"]+" does not exist/.test(c.message ?? "")) return true;
    cur = c.cause;
  }
  return false;
}

export class SeoNotInstalled extends Error {
  constructor() { super("SEO tables are not installed yet. Apply db/migrations/0021_seo_engine.sql."); }
}

/** Runs a query; a missing SEO table becomes SeoNotInstalled instead of a 500 with SQL in it. */
export async function seoRows<T>(db: Db, q: SQL): Promise<T[]> {
  try { return await rows<T>(db, q); } catch (e) { if (isMissingTable(e)) throw new SeoNotInstalled(); throw e; }
}

export async function seoInstalled(db: Db): Promise<boolean> {
  const [r] = await rows<{ ok: boolean }>(db, sql`select to_regclass('public.seo_job_runs') is not null and to_regclass('public.attribution_sessions') is not null as ok`);
  return !!r?.ok;
}
