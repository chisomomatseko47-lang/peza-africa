// Sync jobs for the growth connectors: Search Console index status, GA4 acquisition,
// Meta and TikTok insights and catalogue status. Read-only against every platform;
// results go to the tables in db/migrations/0023_growth_connectors.sql.
// A job with missing credentials or tables records "skipped" with the exact reason.

import { sql, type SQL } from "drizzle-orm";
import { SEO_CATEGORIES } from "../../shared/seoCategories.js";
import { SITE } from "../lib/seo.js";
import { rows, type Db } from "./db.js";
import { parseServiceAccount } from "./google.js";
import { fetchSitemaps, inspectUrl } from "./searchConsole.js";
import { fetchGa4Acquisition, ga4Property } from "./analytics.js";
import { fetchInstagramInsights, fetchMetaCatalog, fetchPageInsights, metaConfig, metaMissing, type InsightValue } from "./meta.js";
import { fetchTikTokAccount, fetchTikTokCatalog, tiktokConfig, tiktokMissing } from "./tiktok.js";
import type { JobOutcome } from "./engine.js";

type Env = NodeJS.ProcessEnv;
type Fetch = typeof fetch;

const LUSAKA_OFFSET_MS = 2 * 60 * 60 * 1000;
const lusakaToday = () => new Date(Date.now() + LUSAKA_OFFSET_MS).toISOString().slice(0, 10);
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const values = (list: SQL[]) => sql.join(list, sql`, `);
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

export const CONNECTOR_TABLES = ["seo_gsc_sitemaps", "seo_url_inspections", "ga4_acquisition_daily", "social_insights", "social_profiles", "social_catalog_status"] as const;

export async function connectorsInstalled(db: Db): Promise<boolean> {
  const checks = sql.join(CONNECTOR_TABLES.map((t) => sql`to_regclass(${`public.${t}`}) is not null`), sql` and `);
  const [r] = await rows<{ ok: boolean }>(db, sql`select ${checks} as ok`);
  return !!r?.ok;
}
const NOT_INSTALLED: JobOutcome = { status: "skipped", summary: { reason: "Connector tables are not installed (apply db/migrations/0023_growth_connectors.sql)" } };
const skip = (missing: string[], what: string): JobOutcome => ({ status: "skipped", summary: { reason: `${what} is not connected`, missing } });

// ---------------------------------------------------------- Search Console index status

/** Which URLs to inspect today: home and categories first, then products not inspected for longest. */
export async function urlsToInspect(db: Db, limit: number): Promise<string[]> {
  const fixed = [`${SITE}/`, ...Object.keys(SEO_CATEGORIES).map((s) => `${SITE}/${s}`)];
  const recent = new Set((await rows<{ url: string }>(db, sql`select distinct url from seo_url_inspections where inspected_at > now() - interval '7 days'`)).map((r) => r.url));
  const products = await rows<{ url: string }>(db, sql`
    select ${SITE} || '/product/' || p.id as url from products p
    left join lateral (select max(inspected_at) as at from seo_url_inspections i where i.url = ${SITE} || '/product/' || p.id) last on true
    where p.is_active and coalesce(p.slug, '') not like 'demo-%'
    order by last.at nulls first, p.id limit ${limit * 2}`);
  return [...fixed.filter((u) => !recent.has(u)), ...products.map((p) => p.url).filter((u) => !recent.has(u))].slice(0, limit);
}

export async function gscIndexStatus(db: Db, env: Env = process.env, fetchImpl: Fetch = fetch): Promise<JobOutcome> {
  if (!parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON)) return skip(["GOOGLE_SERVICE_ACCOUNT_JSON"], "Search Console");
  if (!(await connectorsInstalled(db))) return NOT_INSTALLED;
  const sitemaps = await fetchSitemaps(env, fetchImpl);
  for (const s of sitemaps) {
    await db.execute(sql`insert into seo_gsc_sitemaps (path, last_submitted, last_downloaded, is_pending, warnings, errors, submitted, indexed, checked_at)
      values (${s.path}, ${s.lastSubmitted}::timestamptz, ${s.lastDownloaded}::timestamptz, ${s.isPending}, ${s.warnings}, ${s.errors}, ${s.submitted}, ${s.indexed}, now())
      on conflict (path) do update set last_submitted = excluded.last_submitted, last_downloaded = excluded.last_downloaded, is_pending = excluded.is_pending,
        warnings = excluded.warnings, errors = excluded.errors, submitted = excluded.submitted, indexed = excluded.indexed, checked_at = now()`);
  }
  const limit = Math.max(0, Math.min(Number(env.GSC_INSPECT_DAILY ?? 20) || 0, 200));
  const urls = await urlsToInspect(db, limit);
  let inspected = 0, failed = 0;
  for (const url of urls) {
    try {
      const r = await inspectUrl(url, env, fetchImpl);
      await db.execute(sql`insert into seo_url_inspections (url, verdict, coverage_state, indexing_state, robots_txt_state, page_fetch_state, last_crawl_time, google_canonical, user_canonical)
        values (${url}, ${r.verdict}, ${r.coverageState}, ${r.indexingState}, ${r.robotsTxtState}, ${r.pageFetchState}, ${r.lastCrawlTime}::timestamptz, ${r.googleCanonical}, ${r.userCanonical})`);
      inspected++;
    } catch (e) {
      failed++;
      await db.execute(sql`insert into seo_url_inspections (url, error) values (${url}, ${errText(e)})`);
      if (/\((403|429)\)/.test(errText(e))) break; // no access or out of quota: stop for today
    }
  }
  return { status: failed && !inspected && urls.length ? "partial" : "ok", summary: { sitemaps: sitemaps.length, inspected, failed } };
}

// ---------------------------------------------------------- GA4

export async function pullGa4(db: Db, env: Env = process.env, fetchImpl: Fetch = fetch): Promise<JobOutcome> {
  const missing = [...(parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON) ? [] : ["GOOGLE_SERVICE_ACCOUNT_JSON"]), ...(ga4Property(env) ? [] : ["GA4_PROPERTY_ID"])];
  if (missing.length) return skip(missing, "GA4 reporting");
  if (!(await connectorsInstalled(db))) return NOT_INSTALLED;
  // GA4 keeps revising the last ~48 hours, so re-pull a 4-day window every day.
  const endDate = addDays(lusakaToday(), -1), startDate = addDays(endDate, -3);
  const data = await fetchGa4Acquisition({ startDate, endDate, env, fetchImpl });
  await db.execute(sql`delete from ga4_acquisition_daily where date between ${startDate}::date and ${endDate}::date`);
  for (let i = 0; i < data.length; i += 300) {
    const chunk = data.slice(i, i + 300).map((r) => sql`(${r.date}::date, ${r.source.slice(0, 300)}, ${r.medium.slice(0, 300)}, ${r.campaign.slice(0, 300)}, ${r.landingPage.slice(0, 1000)}, ${r.sessions}, ${r.users}, ${r.keyEvents}, ${r.purchases}, ${r.revenue})`);
    await db.execute(sql`insert into ga4_acquisition_daily (date, source, medium, campaign, landing_page, sessions, users, key_events, purchases, ga4_revenue) values ${values(chunk)}
      on conflict (date, source, medium, campaign, landing_page) do update set sessions = excluded.sessions, users = excluded.users, key_events = excluded.key_events,
        purchases = excluded.purchases, ga4_revenue = excluded.ga4_revenue, fetched_at = now()`);
  }
  return { summary: { startDate, endDate, rows: data.length } };
}

// ---------------------------------------------------------- Meta and TikTok

async function saveInsights(db: Db, platform: string, accountId: string, list: InsightValue[]) {
  for (let i = 0; i < list.length; i += 300) {
    const chunk = list.slice(i, i + 300).map((v) => sql`(${platform}, ${accountId}, ${v.date}::date, ${v.metric}, ${v.value})`);
    await db.execute(sql`insert into social_insights (platform, account_id, date, metric, value) values ${values(chunk)}
      on conflict (platform, account_id, date, metric) do update set value = excluded.value, fetched_at = now()`);
  }
}
const saveProfile = (db: Db, platform: string, accountId: string, profile: Record<string, unknown>, errors: unknown[]) =>
  db.execute(sql`insert into social_profiles (platform, account_id, profile, errors) values (${platform}, ${accountId}, ${JSON.stringify(profile)}::jsonb, ${JSON.stringify(errors)}::jsonb)`);

/** Facebook Page, Instagram and TikTok account insights. Each platform is independent. */
export async function socialInsights(db: Db, env: Env = process.env, fetchImpl: Fetch = fetch): Promise<JobOutcome> {
  const m = metaMissing(env), t = tiktokMissing(env);
  if (m.page.length && m.instagram.length && t.account.length) return skip([...new Set([...m.page, ...m.instagram, ...t.account])], "Meta and TikTok");
  if (!(await connectorsInstalled(db))) return NOT_INSTALLED;
  const yesterday = addDays(lusakaToday(), -1);
  const summary: Record<string, unknown> = {};
  let problems = 0;
  const run = async (key: string, missing: string[], fn: () => Promise<{ saved: number; rejected: number }>) => {
    if (missing.length) { summary[key] = { skipped: true, missing }; return; }
    try { const r = await fn(); summary[key] = r; if (r.rejected) problems++; }
    catch (e) { problems++; summary[key] = { error: errText(e) }; }
  };
  const mc = metaConfig(env), tc = tiktokConfig(env);
  await run("facebook", m.page, async () => {
    const r = await fetchPageInsights(addDays(yesterday, -2), yesterday, env, fetchImpl);
    await saveInsights(db, "facebook", mc.pageId!, r.values);
    await saveProfile(db, "facebook", mc.pageId!, r.profile, r.errors);
    return { saved: r.values.length, rejected: r.errors.length };
  });
  await run("instagram", m.instagram, async () => {
    const r = await fetchInstagramInsights(yesterday, env, fetchImpl);
    await saveInsights(db, "instagram", mc.igUserId!, r.values);
    await saveProfile(db, "instagram", mc.igUserId!, r.profile, r.errors);
    return { saved: r.values.length, rejected: r.errors.length };
  });
  await run("tiktok", t.account, async () => {
    const r = await fetchTikTokAccount(addDays(yesterday, -6), yesterday, env, fetchImpl);
    await saveInsights(db, "tiktok", tc.businessId!, r.values);
    await saveProfile(db, "tiktok", tc.businessId!, r.profile, []);
    return { saved: r.values.length, rejected: 0 };
  });
  return { status: problems ? "partial" : "ok", summary };
}

/** Meta and TikTok catalogue status (product counts, feed upload errors). */
export async function catalogStatus(db: Db, env: Env = process.env, fetchImpl: Fetch = fetch): Promise<JobOutcome> {
  const m = metaMissing(env), t = tiktokMissing(env);
  if (m.catalog.length && t.catalog.length) return skip([...new Set([...m.catalog, ...t.catalog])], "Meta and TikTok catalogues");
  if (!(await connectorsInstalled(db))) return NOT_INSTALLED;
  const summary: Record<string, unknown> = {};
  let problems = 0;
  const check = async (platform: string, catalogId: string | null, missing: string[], fn: () => Promise<{ name: string | null; productCount: number | null; detail: Record<string, unknown> }>) => {
    if (missing.length) { summary[platform] = { skipped: true, missing }; return; }
    try {
      const r = await fn();
      await db.execute(sql`insert into social_catalog_status (platform, catalog_id, name, product_count, detail) values (${platform}, ${catalogId}, ${r.name}, ${r.productCount}, ${JSON.stringify(r.detail)}::jsonb)`);
      summary[platform] = { productCount: r.productCount };
    } catch (e) {
      problems++;
      await db.execute(sql`insert into social_catalog_status (platform, catalog_id, error) values (${platform}, ${catalogId ?? "?"}, ${errText(e)})`);
      summary[platform] = { error: errText(e) };
    }
  };
  await check("meta", metaConfig(env).catalogId, m.catalog, () => fetchMetaCatalog(env, fetchImpl));
  await check("tiktok", tiktokConfig(env).catalogId, t.catalog, () => fetchTikTokCatalog(env, fetchImpl));
  return { status: problems ? "partial" : "ok", summary };
}
