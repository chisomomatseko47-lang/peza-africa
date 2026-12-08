// Read models for the dashboard: Search Console index status, GA4 joined with
// first-party attribution, Meta/TikTok insights and catalogue status.
// Revenue always comes from Peza's own orders. GA4 revenue is shown only as a
// cross-check, so a sale is never counted twice.

import { sql } from "drizzle-orm";
import { rows, type Db } from "./db.js";
import { connectorsInstalled } from "./connectorJobs.js";

const SALES = sql`('paid','processing','shipped','delivered')`;

export async function indexStatus(db: Db) {
  if (!(await connectorsInstalled(db))) return { installed: false as const };
  const sitemaps = await rows<{ path: string; submitted: number; indexed: number | null; warnings: number; errors: number; isPending: boolean; lastDownloaded: string | null; checkedAt: string }>(db, sql`
    select path, submitted, indexed, warnings, errors, is_pending as "isPending", to_char(last_downloaded at time zone 'Africa/Lusaka', 'YYYY-MM-DD HH24:MI') as "lastDownloaded",
      to_char(checked_at at time zone 'Africa/Lusaka', 'YYYY-MM-DD HH24:MI') as "checkedAt" from seo_gsc_sitemaps order by path`);
  const urls = await rows<{ url: string; verdict: string | null; coverage: string | null; indexing: string | null; fetch: string | null; lastCrawl: string | null; googleCanonical: string | null; userCanonical: string | null; error: string | null; at: string }>(db, sql`
    select distinct on (url) url, verdict, coverage_state as coverage, indexing_state as indexing, page_fetch_state as fetch,
      to_char(last_crawl_time at time zone 'Africa/Lusaka', 'YYYY-MM-DD') as "lastCrawl", google_canonical as "googleCanonical", user_canonical as "userCanonical", error,
      to_char(inspected_at at time zone 'Africa/Lusaka', 'YYYY-MM-DD') as at
    from seo_url_inspections order by url, inspected_at desc`);
  const coverage = new Map<string, number>();
  for (const u of urls) { const k = u.error ? "Inspection failed" : u.coverage ?? "Unknown"; coverage.set(k, (coverage.get(k) ?? 0) + 1); }
  return {
    installed: true as const, sitemaps,
    urls: urls.sort((a, b) => Number(a.verdict === "PASS") - Number(b.verdict === "PASS")).slice(0, 200),
    coverage: [...coverage.entries()].map(([state, n]) => ({ state, n })).sort((a, b) => b.n - a.n),
    inspected: urls.length, passing: urls.filter((u) => u.verdict === "PASS").length,
  };
}

/** GA4 traffic joined with first-party sessions and orders on source / medium / campaign. */
export async function analytics(db: Db, days: number) {
  if (!(await connectorsInstalled(db))) return { installed: false as const };
  const range = sql`date >= (current_date - ${days}::int)`;
  const since = sql`now() - make_interval(days => ${days}::int)`;
  const [ga4] = await rows<{ sessions: number; users: number; keyEvents: number; purchases: number; ga4Revenue: number; lastDate: string | null }>(db, sql`
    select coalesce(sum(sessions),0)::int as sessions, coalesce(sum(users),0)::int as users, coalesce(sum(key_events),0)::float8 as "keyEvents",
      coalesce(sum(purchases),0)::int as purchases, coalesce(sum(ga4_revenue),0)::float8 as "ga4Revenue", to_char(max(date), 'YYYY-MM-DD') as "lastDate"
    from ga4_acquisition_daily where ${range}`);
  const [fp] = await rows<{ sessions: number; orders: number; revenue: number }>(db, sql`
    select (select count(*)::int from attribution_sessions where started_at >= ${since}) as sessions, count(distinct o.id)::int as orders, coalesce(sum(o.total),0)::float8 as revenue
    from orders o join order_attribution a on a.order_id = o.id where o.status in ${SALES} and o.created_at >= ${since}`);
  // GA4 writes "(direct)", "(none)" and "(not set)" for empty values; first-party uses null. Normalise both sides the same way.
  const campaigns = await rows<{ source: string; medium: string; campaign: string; ga4Sessions: number; ga4Users: number; ga4KeyEvents: number; ga4Revenue: number; sessions: number; orders: number; revenue: number }>(db, sql`
    with g as (
      select lower(source) as source, lower(medium) as medium, lower(campaign) as campaign, sum(sessions)::int as s, sum(users)::int as u, sum(key_events)::float8 as k, sum(ga4_revenue)::float8 as r
      from ga4_acquisition_daily where ${range} group by 1,2,3),
    f as (
      select lower(coalesce(s.source, '(direct)')) as source, lower(coalesce(s.medium, '(none)')) as medium, lower(coalesce(s.campaign, '(not set)')) as campaign,
        count(distinct s.id)::int as s, count(distinct o.id)::int as o, coalesce(sum(o.total),0)::float8 as r
      from attribution_sessions s left join order_attribution a on a.session_id = s.id left join orders o on o.id = a.order_id and o.status in ${SALES}
      where s.started_at >= ${since} group by 1,2,3)
    select coalesce(g.source, f.source) as source, coalesce(g.medium, f.medium) as medium, coalesce(g.campaign, f.campaign) as campaign,
      coalesce(g.s,0) as "ga4Sessions", coalesce(g.u,0) as "ga4Users", coalesce(g.k,0)::float8 as "ga4KeyEvents", coalesce(g.r,0)::float8 as "ga4Revenue",
      coalesce(f.s,0) as sessions, coalesce(f.o,0) as orders, coalesce(f.r,0)::float8 as revenue
    from g full join f on f.source = g.source and f.medium = g.medium and f.campaign = g.campaign
    order by revenue desc, "ga4Sessions" desc, sessions desc limit 60`);
  const landingPages = await rows<{ page: string; ga4Sessions: number; ga4KeyEvents: number; orders: number; revenue: number }>(db, sql`
    with g as (select split_part(landing_page, '?', 1) as page, sum(sessions)::int as s, sum(key_events)::float8 as k from ga4_acquisition_daily where ${range} group by 1),
    f as (select split_part(s.landing_path, '?', 1) as page, count(distinct o.id)::int as o, coalesce(sum(o.total),0)::float8 as r
      from orders o join order_attribution a on a.order_id = o.id join attribution_sessions s on s.id = a.session_id
      where o.status in ${SALES} and o.created_at >= ${since} group by 1)
    select coalesce(g.page, f.page) as page, coalesce(g.s,0) as "ga4Sessions", coalesce(g.k,0)::float8 as "ga4KeyEvents", coalesce(f.o,0) as orders, coalesce(f.r,0)::float8 as revenue
    from g full join f on f.page = g.page order by revenue desc, "ga4Sessions" desc limit 40`);
  const trend = await rows<{ day: string; ga4Sessions: number; sessions: number }>(db, sql`
    with d as (select generate_series(current_date - ${days}::int, current_date - 1, interval '1 day')::date as day)
    select to_char(d.day, 'YYYY-MM-DD') as day,
      coalesce((select sum(sessions) from ga4_acquisition_daily g where g.date = d.day),0)::int as "ga4Sessions",
      (select count(*) from attribution_sessions s where (s.started_at at time zone 'Africa/Lusaka')::date = d.day)::int as sessions
    from d order by d.day`);
  return { installed: true as const, ga4, firstParty: fp, campaigns, landingPages, trend };
}

/** Meta and TikTok: latest profiles, insight series, referral traffic from first-party data, catalogue status. */
export async function social(db: Db, days: number) {
  if (!(await connectorsInstalled(db))) return { installed: false as const };
  const since = sql`now() - make_interval(days => ${days}::int)`;
  const profiles = await rows<{ platform: string; accountId: string; profile: Record<string, unknown>; errors: { metric: string; error: string }[]; at: string }>(db, sql`
    select distinct on (platform) platform, account_id as "accountId", profile, errors, to_char(checked_at at time zone 'Africa/Lusaka', 'YYYY-MM-DD HH24:MI') as at
    from social_profiles order by platform, checked_at desc`);
  const insights = await rows<{ platform: string; metric: string; total: number; days: number; last: string }>(db, sql`
    select platform, metric, sum(value)::float8 as total, count(*)::int as days, to_char(max(date), 'YYYY-MM-DD') as last
    from social_insights where date >= current_date - ${days}::int group by 1,2 order by 1,2`);
  // Referral traffic is first-party (our own sessions and orders), so it exists even before any platform API is connected.
  const referrals = await rows<{ source: string; channel: string; sessions: number; waClicks: number; orders: number; revenue: number }>(db, sql`
    with s as (
      select id, coalesce(source, 'unknown') as source, channel_group as channel from attribution_sessions
      where started_at >= ${since} and (channel_group in ('social', 'paid_social', 'whatsapp') or source in ('facebook', 'instagram', 'tiktok', 'whatsapp'))),
    w as (select session_id, count(*)::int as n from attribution_events where type = 'wa_click' and session_id in (select id from s) group by 1),
    o as (select a.session_id, count(*)::int as n, sum(o.total)::float8 as revenue from order_attribution a join orders o on o.id = a.order_id
      where o.status in ${SALES} and a.session_id in (select id from s) group by 1)
    select s.source, s.channel, count(*)::int as sessions, coalesce(sum(w.n),0)::int as "waClicks", coalesce(sum(o.n),0)::int as orders, coalesce(sum(o.revenue),0)::float8 as revenue
    from s left join w on w.session_id = s.id left join o on o.session_id = s.id
    group by 1,2 order by revenue desc, sessions desc`);
  const catalogs = await rows<{ platform: string; catalogId: string; name: string | null; productCount: number | null; detail: Record<string, unknown>; error: string | null; at: string }>(db, sql`
    select distinct on (platform) platform, catalog_id as "catalogId", name, product_count as "productCount", detail, error,
      to_char(checked_at at time zone 'Africa/Lusaka', 'YYYY-MM-DD HH24:MI') as at from social_catalog_status order by platform, checked_at desc`);
  const [shop] = await rows<{ live: number; withPhoto: number }>(db, sql`
    select count(*)::int as live, count(real_photo)::int as "withPhoto" from products where is_active and coalesce(slug,'') not like 'demo-%'`);
  return { installed: true as const, profiles, insights, referrals, catalogs, shop };
}
