import { Hono } from "hono";
import { z } from "zod";
import { sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import { EVENT_TYPES } from "../../shared/attribution.js";
import { isMissingTable, rows } from "../seo/db.js";

// First-party visit beacon from the shop (src/lib/attribution.ts).
// Always answers 204 so a tracking problem can never surface to shoppers.

const short = (n: number) => z.string().max(n).nullable().optional();
const touch = z.object({
  channelGroup: z.enum(["organic_search", "paid_search", "paid_social", "social", "whatsapp", "ai_search", "email", "referral", "direct"]),
  source: short(200), medium: short(200), campaign: short(200), term: short(200), content: short(200),
  clickIdType: short(20), clickId: short(300), referrerHost: short(200), landingPath: z.string().max(300),
});
export const beaconSchema = z.object({
  v: z.literal(1),
  visitorId: z.string().uuid(),
  sessionId: z.string().uuid(),
  refCode: z.string().regex(/^[A-HJKMNP-Z2-9]{6}$/),
  touch: touch.optional(),
  device: z.enum(["mobile", "tablet", "desktop"]).optional(),
  event: z.object({
    type: z.enum(EVENT_TYPES),
    path: z.string().max(300).optional(),
    productId: z.number().int().positive().max(2_000_000_000).optional(),
    categorySlug: z.string().max(60).optional(),
    value: z.number().min(0).max(100_000_000).optional(),
    orderId: z.number().int().positive().optional(),
  }),
});

// Small per-instance limiter: enough to stop a loop or a naive flood.
const hits = new Map<string, { n: number; reset: number }>();
export function allow(key: string, now = Date.now(), max = 120): boolean {
  const h = hits.get(key);
  if (!h || h.reset < now) { hits.set(key, { n: 1, reset: now + 60_000 }); if (hits.size > 5000) hits.clear(); return true; }
  return ++h.n <= max;
}

export const trackRoutes = new Hono();

trackRoutes.post("/", async (c) => {
  const ip = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!allow(ip)) return c.body(null, 204);
  let body: unknown;
  try { body = await c.req.json(); } catch { return c.body(null, 204); }
  const parsed = beaconSchema.safeParse(body);
  if (!parsed.success) return c.body(null, 204);
  const b = parsed.data;
  if (b.event.type === "purchase") return c.body(null, 204); // purchases are recorded server-side (attribution.linkOrder)
  try {
    const t = b.touch;
    if (t) {
      // First event of a visit creates it. A clashing ref code just leaves the visit without one.
      await db.execute(sql`
        insert into attribution_sessions (id, visitor_id, ref_code, channel_group, source, medium, campaign, term, content, click_id_type, click_id, referrer_host, landing_path, device)
        values (${b.sessionId}, ${b.visitorId}, ${b.refCode}, ${t.channelGroup}, ${t.source ?? null}, ${t.medium ?? null}, ${t.campaign ?? null}, ${t.term ?? null}, ${t.content ?? null},
                ${t.clickIdType ?? null}, ${t.clickId ?? null}, ${t.referrerHost ?? null}, ${t.landingPath}, ${b.device ?? null})
        on conflict do nothing`);
    }
    const updated = await rows<{ id: string }>(db, sql`update attribution_sessions set last_seen_at = now() where id = ${b.sessionId} and visitor_id = ${b.visitorId} returning id`);
    if (!updated.length) return c.body(null, 204); // unknown visit: its first beacon was lost
    const e = b.event;
    await db.execute(sql`insert into attribution_events (session_id, type, path, product_id, category_slug, value)
      values (${b.sessionId}, ${e.type}, ${e.path ?? null}, ${e.productId ?? null}, ${e.categorySlug ?? null}, ${e.value ?? null})`);
  } catch (err) {
    if (!isMissingTable(err)) console.error("[track] insert failed:", err instanceof Error ? err.message : err);
  }
  return c.body(null, 204);
});
