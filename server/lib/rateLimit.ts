import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { rows, type Db } from "./sql.js";

// In-memory fallback, used only if the database counter can't be reached,
// so a database hiccup never blocks people (fail open, per instance).
const hits = new Map<string, number[]>();

export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) { hits.set(key, recent); return false; }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  return true;
}

/** Counts one hit in Postgres (shared by every server instance) and says whether it's within the limit. */
export async function allowShared(db: Db, key: string, max: number, windowMs: number, now = Date.now()): Promise<boolean> {
  const windowStart = new Date(Math.floor(now / windowMs) * windowMs).toISOString();
  try {
    const [r] = await rows<{ hits: number }>(db, sql`insert into rate_limit_hits (key, window_start, hits) values (${key}, ${windowStart}, 1)
      on conflict (key, window_start) do update set hits = rate_limit_hits.hits + 1 returning hits`);
    return (r?.hits ?? 1) <= max;
  } catch {
    return allow(key, max, windowMs, now);
  }
}

export async function limit(db: Db, key: string, max: number, windowMs: number, message = "Too many requests. Please wait a minute and try again.") {
  if (!(await allowShared(db, key, max, windowMs))) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message });
}

/** Deletes counters whose window ended more than a day ago. */
export async function pruneRateLimits(db: Db) {
  const r = await rows<{ n: number }>(db, sql`with d as (delete from rate_limit_hits where window_start < now() - interval '2 days' returning 1) select count(*)::int as n from d`);
  return r[0]?.n ?? 0;
}
