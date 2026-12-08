import { Hono, type Context } from "hono";
import { timingSafeEqual } from "node:crypto";
import { processBatch } from "../lib/outbox.js";
import { syncMarketPrices } from "../lib/marketPrices.js";
import { runMaintenance } from "../lib/opportunityAutomation.js";
import { syncBotCatalog } from "../lib/botCatalogSync.js";

/** Constant-time check of `Authorization: Bearer <CRON_SECRET>`. */
export function cronAuthorized(authHeader: string | null | undefined, secret: string | undefined): boolean {
  if (!secret || !authHeader || !authHeader.startsWith("Bearer ")) return false;
  const given = Buffer.from(authHeader.slice("Bearer ".length));
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export const cronRoutes = new Hono();

/** `alsoAccept` names extra env secrets (one handed to another app) that may also run this job. */
const guarded = (name: string, job: (c: Context) => Promise<object>, alsoAccept: string[] = []) => async (c: Context) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) return c.json({ error: "CRON_SECRET is not configured" }, 500); // fail closed
  const secrets = [secret, ...alsoAccept.map((k) => process.env[k]).filter((s): s is string => !!s)];
  if (!secrets.some((s) => cronAuthorized(c.req.header("authorization"), s))) return c.json({ error: "Unauthorized" }, 401);
  try {
    return c.json(await job(c));
  } catch (e) {
    console.error(`[cron] ${name} failed:`, e instanceof Error ? e.message : e);
    return c.json({ error: `${name} run failed` }, 500);
  }
};

const retryQueue = guarded("retry-queue", () => processBatch({ batchSize: 20 }));
cronRoutes.get("/retry-queue", retryQueue);
cronRoutes.post("/retry-queue", retryQueue);

// ?dry=1 reports what would be published without saving it.
cronRoutes.get("/market-prices", guarded("market-prices", (c) => syncMarketPrices({ dryRun: c.req.query("dry") === "1" })));

// SEO engine. Lusaka 06:00 daily, Monday 06:30 weekly, 1st of the month 07:30 (see vercel.json, UTC).
const seoSchedule = (schedule: "daily" | "sync" | "weekly" | "monthly") => guarded(`seo-${schedule}`, async () => {
  const { db } = await import("../../db/index.js");
  const { runSchedule } = await import("../seo/engine.js");
  return runSchedule(db, schedule, "cron");
});
cronRoutes.get("/seo-daily", seoSchedule("daily"));
cronRoutes.get("/seo-sync", seoSchedule("sync")); // Search Console index, GA4, Meta/TikTok insights: 06:15 Lusaka
cronRoutes.get("/seo-weekly", seoSchedule("weekly"));
cronRoutes.get("/seo-monthly", seoSchedule("monthly"));
// Opportunities upkeep: expire listings, closing-soon reminders, link checks, alert digests.
const opportunities = guarded("opportunities", () => runMaintenance());
cronRoutes.get("/opportunities", opportunities);
cronRoutes.post("/opportunities", opportunities);

// WhatsApp-bot catalog -> shop. Daily full run from Vercel cron; the bot calls
// ?business=<uuid> with CATALOG_SYNC_SECRET right after a seller changes a product.
// ?dry=1 reports what would change without writing.
const botCatalog = guarded("bot-catalog", (c) => syncBotCatalog({ businessId: c.req.query("business") || undefined, dryRun: c.req.query("dry") === "1" }), ["CATALOG_SYNC_SECRET"]);
cronRoutes.get("/bot-catalog", botCatalog);
cronRoutes.post("/bot-catalog", botCatalog);
