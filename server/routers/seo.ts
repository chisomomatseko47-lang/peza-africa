import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { router, protectedProcedure } from "../trpc.js";
import { schema } from "../../db/index.js";
import { SeoNotInstalled, seoInstalled, seoRows, rows, type Db } from "../seo/db.js";
import { parseServiceAccount } from "../seo/google.js";
import { checkSearchConsole, gscSite } from "../seo/searchConsole.js";
import { geminiConfigured, geminiModel } from "../seo/gemini.js";
import { classifyIntent, conversionRelevance } from "../seo/keywords.js";
import { SCHEDULES, jobFn, runJob, runSchedule, type JobName, type Schedule } from "../seo/engine.js";
import { checkGa4, ga4Property } from "../seo/analytics.js";
import { checkMeta, metaConfig, metaMissing } from "../seo/meta.js";
import { checkTikTok, tiktokMissing } from "../seo/tiktok.js";
import { analytics, indexStatus, social } from "../seo/connectorQueries.js";

const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Admin account required" });
  return next();
});

const SALES = sql`('paid','processing','shipped','delivered')`;
const days = z.number().int().min(1).max(365).default(28);

/** A missing SEO table becomes a clear message instead of a 500. */
async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) {
    if (e instanceof SeoNotInstalled) throw new TRPCError({ code: "PRECONDITION_FAILED", message: e.message });
    throw e;
  }
}

type Status = "connected" | "configured" | "not_connected" | "not_built";

/** Meta and TikTok rows: "needs" names the exact env vars still missing, then the approvals behind them. */
function socialIntegrations(env: NodeJS.ProcessEnv, lastOk: Record<string, string | null>): Integration[] {
  const m = metaMissing(env), t = tiktokMissing(env), c = metaConfig(env);
  const status = (missing: string[], job: string): Status => (missing.length ? "not_connected" : lastOk[job] ? "connected" : "configured");
  const metaToken = "System-user access token from Meta Business Manager (Business settings > System users), separate from the WhatsApp token, with pages_read_engagement, read_insights, instagram_basic, instagram_manage_insights and catalog_management (read)";
  return [
    { key: "facebook_page", name: "Facebook Page insights", status: status(m.page, "social_insights"), detail: m.page.length ? `Missing: ${m.page.join(", ")}` : `Page ${c.pageId}, Graph API ${c.version}`,
      needs: m.page.length ? [`Set ${m.page.join(" and ")} in Vercel`, metaToken, "Meta App in Live mode with the permissions approved through App Review"] : [] },
    { key: "instagram", name: "Instagram insights", status: status(m.instagram, "social_insights"), detail: m.instagram.length ? `Missing: ${m.instagram.join(", ")}` : `Account ${c.igUserId}`,
      needs: m.instagram.length ? [`Set ${m.instagram.join(" and ")} in Vercel`, "Instagram professional (business or creator) account linked to the Facebook Page", "META_IG_USER_ID is the Instagram business account id from the Page's instagram_business_account field"] : [] },
    { key: "meta_catalog", name: "Meta Commerce catalogue status", status: status(m.catalog, "catalog_status"), detail: m.catalog.length ? `Missing: ${m.catalog.join(", ")}` : `Catalogue ${c.catalogId}`,
      needs: m.catalog.length ? [`Set ${m.catalog.join(" and ")} in Vercel`, "Create a catalogue in Commerce Manager (real product photos needed before listing products)"] : [] },
    { key: "tiktok_account", name: "TikTok account insights", status: status(t.account, "social_insights"), detail: t.account.length ? `Missing: ${t.account.join(", ")}` : "TikTok API for Business",
      needs: t.account.length ? [`Set ${t.account.join(" and ")} in Vercel`, "TikTok Business account + a TikTok for Business developer app approved for the Business (account) API scopes", "Authorise the app on the Peza account (OAuth) to get the access token and business_id"] : [] },
    { key: "tiktok_catalog", name: "TikTok catalogue status", status: status(t.catalog, "catalog_status"), detail: t.catalog.length ? `Missing: ${t.catalog.join(", ")}` : "TikTok catalogue",
      needs: t.catalog.length ? [`Set ${t.catalog.join(" and ")} in Vercel`, "TikTok Business Center with a catalogue (check catalogue and TikTok Shop availability for Zambia first)"] : [] },
  ];
}
export interface Integration { key: string; name: string; status: Status; detail: string; needs: string[] }

/** What is actually set up. "configured" = credentials present but not yet proven by a live call. */
export function integrationStatus(env: NodeJS.ProcessEnv, lastOk: Record<string, string | null> = {}): Integration[] {
  const sa = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const proven = (job: string, base: Status): Status => (base === "configured" && lastOk[job] ? "connected" : base);
  return [
    { key: "search_console", name: "Google Search Console", status: proven("search_console_pull", sa ? "configured" : "not_connected"), detail: sa ? `Property ${gscSite(env)}${lastOk.search_console_pull ? `, last pull ${lastOk.search_console_pull}` : ", no successful pull yet"}` : "No service account",
      needs: ["Verify the domain property sc-domain:peza.africa (DNS TXT record)", "Create a Google Cloud service account, enable the Search Console API", "Add the service account email as a user on the property", "Set GOOGLE_SERVICE_ACCOUNT_JSON (and GSC_SITE_URL if not sc-domain:peza.africa) in Vercel"] },
    { key: "ga4_events", name: "GA4 events (shop)", status: env.VITE_GA4_MEASUREMENT_ID ? "configured" : "not_connected", detail: env.VITE_GA4_MEASUREMENT_ID ? `Measurement ID ${env.VITE_GA4_MEASUREMENT_ID}` : "Shop events are recorded first-party only",
      needs: ["Create a GA4 property and web data stream", "Set VITE_GA4_MEASUREMENT_ID in Vercel and redeploy", "Mark 'purchase' and 'generate_lead' as key events in GA4"] },
    { key: "ga4_data", name: "GA4 reporting API", status: proven("ga4_pull", sa && ga4Property(env) ? "configured" : "not_connected"), detail: env.GA4_PROPERTY_ID ? `Property ${env.GA4_PROPERTY_ID}` : "Not set",
      needs: ["Enable the Google Analytics Data API on the same Cloud project", "Give the service account Viewer access to the GA4 property", "Set GA4_PROPERTY_ID"] },
    { key: "pagespeed", name: "PageSpeed Insights", status: proven("core_web_vitals", env.PAGESPEED_API_KEY ? "configured" : "not_connected"), detail: env.PAGESPEED_API_KEY ? "API key set" : "Keyless quota is exhausted; a key is required",
      needs: ["Create an API key in Google Cloud restricted to the PageSpeed Insights API", "Set PAGESPEED_API_KEY"] },
    { key: "gemini", name: "Gemini research", status: geminiConfigured(env) ? "configured" : "not_connected", detail: geminiConfigured(env) ? `Model ${geminiModel(env)}` : "Templates are used instead",
      needs: ["Set GEMINI_API_KEY (and optionally GEMINI_MODEL)", "Agree a monthly usage cap in Google AI Studio"] },
    { key: "whatsapp_attribution", name: "WhatsApp enquiry attribution", status: "connected", detail: "First-party ref codes in click-to-chat messages; read from incoming messages. The Infobip/Meta number setup is untouched.", needs: [] },
    { key: "merchant_center", name: "Google Merchant Center", status: "not_built", detail: "Blocked until products have real photos and a published return policy", needs: ["Merchant Center account with shop.peza.africa verified and claimed", "Return policy page", "Real product photos", "Approval to build the product feed"] },
    { key: "business_profile", name: "Google Business Profile", status: "not_built", detail: "Only if Peza has a real address or service area that meets Google's rules", needs: ["Confirm eligibility", "Verify the listing", "Apply for Business Profile API access"] },
    ...socialIntegrations(env, lastOk),
    { key: "pixels", name: "Meta Pixel / Conversions API and TikTok Pixel / Events API", status: "not_built", detail: "Ad pixels send visitor data to Meta and TikTok, so they wait for a cookie and consent notice. Referral traffic from these platforms is already measured first-party.",
      needs: ["Approve a cookie/consent notice", "Pixel ID + Conversions API token (Meta), Pixel ID + Events API token (TikTok)", "Approval to build"] },
  ];
}

async function lastSuccess(db: Db): Promise<Record<string, string | null>> {
  const r = await rows<{ job: string; at: string }>(db, sql`select job, to_char(max(finished_at) at time zone 'Africa/Lusaka', 'YYYY-MM-DD HH24:MI') as at from seo_job_runs where status in ('ok','partial') group by job`);
  return Object.fromEntries(r.map((x) => [x.job, x.at]));
}

export const seoRouter = router({
  overview: adminProcedure.input(z.object({ days }).default({ days: 28 })).query(async ({ ctx, input }) => {
    const installed = await seoInstalled(ctx.db);
    if (!installed) return { installed: false as const, integrations: integrationStatus(process.env) };
    const d = input.days;
    const since = sql`now() - make_interval(days => ${d}::int)`;
    const lastOk = await lastSuccess(ctx.db);
    const [audit] = await rows<{ id: number; score: number | null; pages: number; at: string; summary: Record<string, unknown> }>(ctx.db, sql`
      select id, score, pages_checked as pages, to_char(finished_at at time zone 'Africa/Lusaka', 'YYYY-MM-DD HH24:MI') as at, summary from seo_audits where finished_at is not null order by id desc limit 1`);
    const scoreTrend = await rows<{ day: string; score: number }>(ctx.db, sql`select to_char(finished_at at time zone 'Africa/Lusaka', 'YYYY-MM-DD') as day, score from seo_audits where finished_at >= now() - interval '60 days' order by id`);
    const issuesByCode = audit ? await rows<{ code: string; severity: string; n: number; message: string }>(ctx.db, sql`
      select code, severity, count(*)::int as n, min(message) as message from seo_issues where audit_id = ${audit.id} group by code, severity
      order by array_position(array['critical','high','medium','low'], severity), n desc`) : [];
    const gscOn = !!parseServiceAccount(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
    const [gsc] = await rows<{ clicks: number; impressions: number; position: number | null; days: number; lastDate: string | null }>(ctx.db, sql`
      select coalesce(sum(clicks),0)::int as clicks, coalesce(sum(impressions),0)::int as impressions,
        (sum(position*impressions)/nullif(sum(impressions),0))::float8 as position, count(distinct date)::int as days, max(date)::text as "lastDate"
      from seo_search_snapshots where date >= current_date - ${d}::int`);
    const gscSeries = await rows<{ day: string; clicks: number; impressions: number }>(ctx.db, sql`
      select date::text as day, sum(clicks)::int as clicks, sum(impressions)::int as impressions from seo_search_snapshots where date >= current_date - ${d}::int group by date order by date`);
    const [pagesWithImpr] = await rows<{ n: number }>(ctx.db, sql`select count(distinct page)::int as n from seo_search_snapshots where date >= current_date - ${d}::int and impressions > 0`);
    const channels = await rows<{ channel: string; sessions: number; waClicks: number; orders: number; revenue: number; repeatOrders: number }>(ctx.db, sql`
      with s as (select id, channel_group from attribution_sessions where started_at >= ${since}),
      ev as (select s.channel_group, count(*) filter (where e.type = 'wa_click')::int as wa from attribution_events e join s on s.id = e.session_id group by 1),
      ord as (
        select s2.channel_group, o.id, o.total, o.user_id,
          exists (select 1 from orders p where p.user_id = o.user_id and p.id < o.id and p.status in ${SALES}) as repeat
        from orders o join order_attribution a on a.order_id = o.id join attribution_sessions s2 on s2.id = a.session_id
        where o.status in ${SALES} and o.created_at >= ${since})
      select c.channel_group as channel,
        (select count(*) from s where s.channel_group = c.channel_group)::int as sessions,
        coalesce((select wa from ev where ev.channel_group = c.channel_group), 0)::int as "waClicks",
        (select count(*) from ord where ord.channel_group = c.channel_group)::int as orders,
        coalesce((select sum(total) from ord where ord.channel_group = c.channel_group), 0)::float8 as revenue,
        (select count(*) from ord where ord.channel_group = c.channel_group and repeat)::int as "repeatOrders"
      from (select distinct channel_group from s union select distinct channel_group from ord) c order by revenue desc, sessions desc`);
    const sources = await rows<{ source: string; sessions: number }>(ctx.db, sql`
      select coalesce(source, 'direct') as source, count(*)::int as sessions from attribution_sessions where started_at >= ${since} group by 1 order by 2 desc limit 12`);
    const [orderTotals] = await rows<{ orders: number; revenue: number; attributed: number }>(ctx.db, sql`
      select count(*)::int as orders, coalesce(sum(total),0)::float8 as revenue, count(a.order_id)::int as attributed
      from orders o left join order_attribution a on a.order_id = o.id where o.status in ${SALES} and o.created_at >= ${since}`);
    const [products] = await rows<{ eligible: number; optimised: number; pending: number; noPhoto: number; thin: number }>(ctx.db, sql`
      select count(*)::int as eligible,
        count(*) filter (where exists (select 1 from seo_product_overrides o where o.product_id = p.id))::int as optimised,
        count(*) filter (where exists (select 1 from seo_approvals a where a.kind = 'product_seo' and a.target_id = p.id::text and a.status = 'pending'))::int as pending,
        count(*) filter (where p.real_photo is null)::int as "noPhoto",
        count(*) filter (where length(coalesce(p.description,'')) < 80)::int as thin
      from products p where p.is_active and p.stock > 0 and coalesce(p.slug,'') not like 'demo-%'`);
    const [kw] = await rows<{ total: number; verified: number; hypothesis: number; withVolume: number }>(ctx.db, sql`
      select count(*)::int as total, count(*) filter (where confidence = 'verified')::int as verified,
        count(*) filter (where confidence = 'hypothesis')::int as hypothesis, count(*) filter (where search_volume is not null)::int as "withVolume" from seo_keywords`);
    const topKeywords = await rows<{ keyword: string; position: number | null; impressions: number | null; clicks: number | null; opportunity: number | null; targetUrl: string | null }>(ctx.db, sql`
      select keyword, position::float8, impressions, clicks, opportunity_score::float8 as opportunity, target_url as "targetUrl" from seo_keywords where source = 'gsc' order by clicks desc nulls last, impressions desc nulls last limit 10`);
    const [approvals] = await rows<{ pending: number }>(ctx.db, sql`select count(*)::int as pending from seo_approvals where status = 'pending'`);
    const [comp] = await rows<{ competitors: number; observations: number }>(ctx.db, sql`select (select count(*) from seo_competitors)::int as competitors, (select count(*) from seo_competitor_observations where observed_at >= ${since})::int as observations`);
    const jobs = await rows<{ id: number; job: string; trigger: string; status: string; started: string; ms: number | null; error: string | null; summary: Record<string, unknown> }>(ctx.db, sql`
      select id, job, trigger, status, to_char(started_at at time zone 'Africa/Lusaka', 'YYYY-MM-DD HH24:MI') as started,
        (extract(epoch from finished_at - started_at) * 1000)::int as ms, error, summary from seo_job_runs order by id desc limit 20`);
    const cwv = await rows<{ url: string; strategy: string; performance: number | null; lcpMs: number | null; cls: number | null; at: string }>(ctx.db, sql`
      select distinct on (url, strategy) url, strategy, performance, lcp_ms as "lcpMs", cls::float8, to_char(created_at at time zone 'Africa/Lusaka', 'YYYY-MM-DD') as at from seo_cwv_runs order by url, strategy, id desc`);
    return {
      installed: true as const, days: d, integrations: integrationStatus(process.env, lastOk),
      health: audit ? { score: audit.score, pages: audit.pages, at: audit.at, summary: audit.summary, issues: issuesByCode, trend: scoreTrend } : null,
      searchConsole: gscOn ? { ...gsc, ctr: gsc.impressions ? gsc.clicks / gsc.impressions : null, series: gscSeries, pagesWithImpressions: pagesWithImpr?.n ?? 0 } : null,
      channels, sources, orders: orderTotals, products, keywords: { ...kw, top: topKeywords }, approvalsPending: approvals?.pending ?? 0,
      competitors: comp, jobs, cwv,
    };
  }),

  attribution: adminProcedure.input(z.object({ days })).query(({ ctx, input }) => guard(async () => {
    const since = sql`now() - make_interval(days => ${input.days}::int)`;
    const campaigns = await seoRows<{ source: string | null; medium: string | null; campaign: string; sessions: number; orders: number; revenue: number }>(ctx.db, sql`
      select s.source, s.medium, s.campaign, count(distinct s.id)::int as sessions, count(distinct o.id)::int as orders, coalesce(sum(o.total),0)::float8 as revenue
      from attribution_sessions s left join order_attribution a on a.session_id = s.id left join orders o on o.id = a.order_id and o.status in ${SALES}
      where s.started_at >= ${since} and s.campaign is not null group by 1,2,3 order by revenue desc, sessions desc limit 50`);
    const products = await seoRows<{ productId: number; name: string; views: number; waClicks: number; addToCart: number; orders: number; revenue: number; topChannel: string | null }>(ctx.db, sql`
      with ev as (
        select e.product_id, count(*) filter (where e.type = 'product_view')::int as views, count(*) filter (where e.type = 'wa_click')::int as wa,
          count(*) filter (where e.type = 'add_to_cart')::int as atc, mode() within group (order by s.channel_group) as top
        from attribution_events e join attribution_sessions s on s.id = e.session_id where e.created_at >= ${since} and e.product_id is not null group by 1),
      sold as (select oi.product_id, count(distinct o.id)::int as orders, sum(oi.total)::float8 as revenue from order_items oi join orders o on o.id = oi.order_id
        join order_attribution a on a.order_id = o.id where o.status in ${SALES} and o.created_at >= ${since} group by 1)
      select p.id as "productId", p.name, coalesce(ev.views,0) as views, coalesce(ev.wa,0) as "waClicks", coalesce(ev.atc,0) as "addToCart",
        coalesce(sold.orders,0) as orders, coalesce(sold.revenue,0)::float8 as revenue, ev.top as "topChannel"
      from products p left join ev on ev.product_id = p.id left join sold on sold.product_id = p.id
      where ev.product_id is not null or sold.product_id is not null order by revenue desc, views desc limit 50`);
    // Organic keywords aren't in the referrer. Estimate: share each organic order's revenue across the
    // Search Console queries for its landing page, by clicks. Always labelled as an estimate.
    const keywords = await seoRows<{ query: string; landingPage: string; clicks: number; estRevenue: number; orders: number }>(ctx.db, sql`
      with org as (select s.landing_path, o.id, o.total from orders o join order_attribution a on a.order_id = o.id join attribution_sessions s on s.id = a.session_id
        where s.channel_group = 'organic_search' and o.status in ${SALES} and o.created_at >= ${since}),
      q as (select regexp_replace(page, '^https?://[^/]+', '') as path, query, sum(clicks)::int as clicks from seo_search_snapshots where date >= current_date - ${input.days}::int group by 1, 2),
      tot as (select path, sum(clicks) as c from q group by 1)
      select q.query, q.path as "landingPage", q.clicks, count(org.id)::int as orders,
        coalesce(sum(org.total * q.clicks / nullif(tot.c, 0)), 0)::float8 as "estRevenue"
      from q join tot using (path) left join org on (case when org.landing_path = '' then '/' else split_part(org.landing_path, '?', 1) end) = (case when q.path = '' then '/' else q.path end)
      group by 1, 2, 3 having count(org.id) > 0 or q.clicks > 0 order by "estRevenue" desc, q.clicks desc limit 50`);
    const funnel = await seoRows<{ type: string; n: number }>(ctx.db, sql`select type, count(*)::int as n from attribution_events where created_at >= ${since} group by 1`);
    return { campaigns, products, keywords, funnel };
  })),

  issues: adminProcedure.input(z.object({ code: z.string().max(60).optional() }).default({})).query(({ ctx, input }) => guard(async () => {
    const [audit] = await seoRows<{ id: number }>(ctx.db, sql`select id from seo_audits where finished_at is not null order by id desc limit 1`);
    if (!audit) return [];
    return seoRows<{ url: string; code: string; severity: string; message: string; detail: unknown }>(ctx.db, sql`
      select url, code, severity, message, detail from seo_issues where audit_id = ${audit.id} ${input.code ? sql`and code = ${input.code}` : sql``}
      order by array_position(array['critical','high','medium','low'], severity), code, url limit 300`);
  })),

  keywords: adminProcedure.input(z.object({ search: z.string().max(100).optional(), confidence: z.enum(["verified", "estimated", "hypothesis"]).optional(), limit: z.number().int().min(1).max(200).default(100), offset: z.number().int().min(0).default(0) })).query(({ ctx, input }) => guard(async () => {
    const where = sql`where true ${input.search ? sql`and k.keyword ilike ${`%${input.search.replace(/[%_\\]/g, "\\$&")}%`}` : sql``} ${input.confidence ? sql`and k.confidence = ${input.confidence}` : sql``}`;
    const items = await seoRows<Record<string, unknown>>(ctx.db, sql`
      select k.id, k.keyword, k.intent, c.name as cluster, c.type as "clusterType", k.target_platform as platform, k.target_url as "targetUrl", k.search_volume as volume, k.volume_source as "volumeSource",
        k.competition, k.difficulty, k.position::float8, k.impressions, k.clicks, k.opportunity_score::float8 as opportunity, k.conversion_relevance as relevance, k.source, k.confidence,
        to_char(k.last_updated at time zone 'Africa/Lusaka', 'YYYY-MM-DD') as updated, k.notes
      from seo_keywords k left join seo_keyword_clusters c on c.id = k.cluster_id ${where}
      order by k.opportunity_score desc nulls last, k.impressions desc nulls last, k.keyword limit ${input.limit} offset ${input.offset}`);
    const [{ total }] = await seoRows<{ total: number }>(ctx.db, sql`select count(*)::int as total from seo_keywords k ${where}`);
    const clusters = await seoRows<{ name: string; type: string; n: number }>(ctx.db, sql`select c.name, c.type, count(k.id)::int as n from seo_keyword_clusters c left join seo_keywords k on k.cluster_id = c.id group by c.id order by n desc limit 50`);
    return { items, total, clusters };
  })),

  addKeyword: adminProcedure.input(z.object({ keyword: z.string().trim().min(2).max(120), targetUrl: z.string().max(300).optional(), platform: z.enum(["google", "facebook", "instagram", "whatsapp", "tiktok", "ai_search"]).default("google"),
    searchVolume: z.number().int().min(0).optional(), volumeSource: z.string().max(60).optional(), notes: z.string().max(500).optional() })).mutation(({ ctx, input }) => guard(async () => {
    if (input.searchVolume !== undefined && !input.volumeSource) throw new TRPCError({ code: "BAD_REQUEST", message: "Say where the search volume comes from (e.g. Keyword Planner)." });
    const intent = classifyIntent(input.keyword);
    await seoRows(ctx.db, sql`insert into seo_keywords (keyword, intent, target_platform, target_url, search_volume, volume_source, conversion_relevance, source, confidence, notes)
      values (${input.keyword.toLowerCase()}, ${intent}, ${input.platform}, ${input.targetUrl ?? null}, ${input.searchVolume ?? null}, ${input.volumeSource ?? null}, ${conversionRelevance(intent)}, 'manual',
        ${input.searchVolume !== undefined ? "verified" : "hypothesis"}, ${input.notes ?? null})
      on conflict (keyword) do update set target_platform = excluded.target_platform, target_url = coalesce(excluded.target_url, seo_keywords.target_url),
        search_volume = coalesce(excluded.search_volume, seo_keywords.search_volume), volume_source = coalesce(excluded.volume_source, seo_keywords.volume_source), notes = coalesce(excluded.notes, seo_keywords.notes), last_updated = now()`);
    return { ok: true };
  })),

  approvals: adminProcedure.input(z.object({ status: z.enum(["pending", "approved", "rejected", "applied", "superseded"]).default("pending"), kind: z.enum(["product_seo", "social_post", "content", "seo_setting"]).optional(), limit: z.number().int().min(1).max(100).default(50) })).query(({ ctx, input }) => guard(async () => {
    return seoRows<{ id: number; kind: string; platform: string; targetType: string | null; targetId: string | null; title: string; proposed: Record<string, unknown>; current: Record<string, unknown> | null; rationale: string | null; generatedBy: string; status: string; createdAt: string; decidedAt: string | null; decisionNote: string | null }>(ctx.db, sql`
      select id, kind, platform, target_type as "targetType", target_id as "targetId", title, proposed, current, rationale, generated_by as "generatedBy", status,
        to_char(created_at at time zone 'Africa/Lusaka', 'YYYY-MM-DD HH24:MI') as "createdAt", to_char(decided_at at time zone 'Africa/Lusaka', 'YYYY-MM-DD HH24:MI') as "decidedAt", decision_note as "decisionNote"
      from seo_approvals where status = ${input.status} ${input.kind ? sql`and kind = ${input.kind}` : sql``} order by created_at desc limit ${input.limit}`);
  })),

  /**
   * Approve or reject a draft. Approving a product SEO draft publishes its title, meta description,
   * H1 and alt text for that product page (and the description only if applyDescription is ticked).
   * Approving a social draft only marks it ready to post by hand: nothing is posted automatically.
   */
  decide: adminProcedure.input(z.object({ id: z.number().int().positive(), decision: z.enum(["approve", "reject"]), note: z.string().max(500).optional(), applyDescription: z.boolean().default(false),
    edits: z.object({ seoTitle: z.string().min(10).max(70).optional(), metaDescription: z.string().min(30).max(170).optional(), h1: z.string().min(2).max(150).optional(), imageAlt: z.string().max(150).optional(), description: z.string().max(3000).optional() }).optional() })).mutation(({ ctx, input }) => guard(async () => {
    const [a] = await seoRows<{ id: number; kind: string; targetId: string | null; proposed: Record<string, unknown>; status: string }>(ctx.db, sql`select id, kind, target_id as "targetId", proposed, status from seo_approvals where id = ${input.id}`);
    if (!a) throw new TRPCError({ code: "NOT_FOUND", message: "Draft not found" });
    if (a.status !== "pending") throw new TRPCError({ code: "BAD_REQUEST", message: `This draft is already ${a.status}` });
    const audit = (action: string, detail: Record<string, unknown>) => ctx.db.insert(schema.adminAuditLog).values({ actorId: ctx.user.id, action, targetType: "seo_approval", targetId: String(a.id), detail });
    if (input.decision === "reject") {
      await ctx.db.execute(sql`update seo_approvals set status = 'rejected', decided_by = ${ctx.user.id}, decided_at = now(), decision_note = ${input.note ?? null} where id = ${a.id} and status = 'pending'`);
      await audit("seo.reject", { kind: a.kind, note: input.note });
      return { status: "rejected" };
    }
    if (a.kind !== "product_seo") {
      await ctx.db.execute(sql`update seo_approvals set status = 'approved', decided_by = ${ctx.user.id}, decided_at = now(), decision_note = ${input.note ?? null} where id = ${a.id} and status = 'pending'`);
      await audit("seo.approve", { kind: a.kind, note: input.note });
      return { status: "approved" };
    }
    const p = { ...(a.proposed as Record<string, string | null>), ...(input.edits ?? {}) };
    const productId = Number(a.targetId);
    const description = input.applyDescription ? (p.description ?? null) : null;
    if (input.applyDescription && !description) throw new TRPCError({ code: "BAD_REQUEST", message: "This draft has no description to apply" });
    await ctx.db.transaction(async (tx) => {
      const claimed = await rows<{ id: number }>(tx, sql`update seo_approvals set status = 'applied', decided_by = ${ctx.user.id}, decided_at = now(), applied_at = now(), decision_note = ${input.note ?? null},
        proposed = ${JSON.stringify(p)}::jsonb where id = ${a.id} and status = 'pending' returning id`);
      if (!claimed.length) throw new TRPCError({ code: "CONFLICT", message: "Someone else decided this draft first" });
      await tx.execute(sql`insert into seo_product_overrides (product_id, title, meta_description, h1, image_alt, approval_id, updated_at)
        values (${productId}, ${p.seoTitle ?? null}, ${p.metaDescription ?? null}, ${p.h1 ?? null}, ${p.imageAlt ?? null}, ${a.id}, now())
        on conflict (product_id) do update set title = excluded.title, meta_description = excluded.meta_description, h1 = excluded.h1, image_alt = excluded.image_alt, approval_id = excluded.approval_id, updated_at = now()`);
      // Keep the old text in the audit log so the change can be undone.
      const [before] = description ? await rows<{ description: string | null }>(tx, sql`select description from products where id = ${productId} for update`) : [];
      if (description) await tx.execute(sql`update products set description = ${description} where id = ${productId}`);
      await tx.insert(schema.adminAuditLog).values({ actorId: ctx.user.id, action: "seo.apply_product", targetType: "product", targetId: String(productId),
        detail: { approvalId: a.id, fields: Object.keys(input.edits ?? {}), descriptionChanged: !!description, ...(description ? { previousDescription: before?.description ?? null } : {}) } });
    });
    return { status: "applied" };
  })),

  /** Social drafts: record that a person posted the approved text. */
  markPosted: adminProcedure.input(z.object({ id: z.number().int().positive(), url: z.string().url().max(500).optional() })).mutation(({ ctx, input }) => guard(async () => {
    const r = await seoRows<{ id: number }>(ctx.db, sql`update seo_approvals set status = 'applied', applied_at = now(), decision_note = coalesce(decision_note || ' · ', '') || ${input.url ? `Posted: ${input.url}` : "Posted"}
      where id = ${input.id} and status = 'approved' and kind = 'social_post' returning id`);
    if (!r.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Only approved social drafts can be marked posted" });
    await ctx.db.insert(schema.adminAuditLog).values({ actorId: ctx.user.id, action: "seo.mark_posted", targetType: "seo_approval", targetId: String(input.id), detail: { url: input.url } });
    return { ok: true };
  })),

  competitors: adminProcedure.query(({ ctx }) => guard(async () => seoRows<{ id: number; name: string; url: string | null; market: string; notes: string | null; lastCheck: Record<string, unknown> | null; lastAt: string | null }>(ctx.db, sql`
    select c.id, c.name, c.url, c.market, c.notes, o.detail as "lastCheck", to_char(o.observed_at at time zone 'Africa/Lusaka', 'YYYY-MM-DD') as "lastAt"
    from seo_competitors c left join lateral (select detail, observed_at from seo_competitor_observations where competitor_id = c.id order by id desc limit 1) o on true order by c.market, c.name`))),

  addCompetitor: adminProcedure.input(z.object({ name: z.string().trim().min(2).max(100), url: z.string().url().max(300).optional(), market: z.enum(["zambia", "africa", "international"]), notes: z.string().max(500).optional() })).mutation(({ ctx, input }) => guard(async () => {
    await seoRows(ctx.db, sql`insert into seo_competitors (name, url, market, notes) values (${input.name}, ${input.url ?? null}, ${input.market}, ${input.notes ?? null})
      on conflict (name) do update set url = excluded.url, market = excluded.market, notes = excluded.notes`);
    return { ok: true };
  })),

  removeCompetitor: adminProcedure.input(z.object({ id: z.number().int().positive() })).mutation(({ ctx, input }) => guard(async () => {
    await seoRows(ctx.db, sql`delete from seo_competitors where id = ${input.id}`);
    return { ok: true };
  })),

  content: adminProcedure.query(({ ctx }) => guard(async () => seoRows<{ id: number; title: string; platform: string; kind: string; keywords: string[]; rationale: string | null; source: string; status: string; createdAt: string }>(ctx.db, sql`
    select id, title, platform, kind, keywords, rationale, source, status, to_char(created_at at time zone 'Africa/Lusaka', 'YYYY-MM-DD') as "createdAt" from seo_content_opportunities order by status = 'open' desc, created_at desc limit 100`))),

  setContentStatus: adminProcedure.input(z.object({ id: z.number().int().positive(), status: z.enum(["open", "drafted", "done", "dismissed"]) })).mutation(({ ctx, input }) => guard(async () => {
    await seoRows(ctx.db, sql`update seo_content_opportunities set status = ${input.status} where id = ${input.id}`);
    return { ok: true };
  })),

  reports: adminProcedure.query(({ ctx }) => guard(async () => seoRows<{ id: number; period: string; start: string; end: string; body: Record<string, unknown> }>(ctx.db, sql`
    select id, period, period_start::text as start, period_end::text as "end", body from seo_reports order by period_start desc, id desc limit 24`))),

  checkIntegrations: adminProcedure.mutation(async () => {
    const out: Record<string, { ok: boolean; detail: string }> = {};
    const env = process.env;
    if (parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON)) out.search_console = await checkSearchConsole();
    if (parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON) && ga4Property(env)) out.ga4_data = await checkGa4();
    if (metaConfig(env).token) { const r = await checkMeta(); for (const k of ["facebook_page", "instagram", "meta_catalog"]) out[k] = r; }
    if (!tiktokMissing(env).account.length) { const r = await checkTikTok(); for (const k of ["tiktok_account", "tiktok_catalog"]) out[k] = r; }
    return out;
  }),

  /** Search Console sitemaps and URL inspection results. */
  indexStatus: adminProcedure.query(({ ctx }) => guard(() => indexStatus(ctx.db))),
  /** GA4 acquisition joined with first-party sessions and orders. */
  analytics: adminProcedure.input(z.object({ days })).query(({ ctx, input }) => guard(() => analytics(ctx.db, input.days))),
  /** Facebook, Instagram and TikTok insights, first-party referral traffic, catalogue status. */
  social: adminProcedure.input(z.object({ days })).query(({ ctx, input }) => guard(() => social(ctx.db, input.days))),

  /** Run a schedule or one job now (same code as the cron). */
  run: adminProcedure.input(z.object({ schedule: z.enum(["daily", "sync", "weekly", "monthly"]).optional(), job: z.string().max(60).optional() })).mutation(async ({ ctx, input }) => {
    if (!(await seoInstalled(ctx.db))) throw new TRPCError({ code: "PRECONDITION_FAILED", message: new SeoNotInstalled().message });
    await ctx.db.insert(schema.adminAuditLog).values({ actorId: ctx.user.id, action: "seo.run", targetType: "seo_job", targetId: input.job ?? input.schedule ?? "?", detail: {} });
    if (input.job) {
      const all = Object.values(SCHEDULES).flat() as string[];
      if (!all.includes(input.job)) throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown job" });
      return { results: [await runJob(ctx.db, input.job, "manual", jobFn(ctx.db, input.job as JobName))] };
    }
    if (!input.schedule) throw new TRPCError({ code: "BAD_REQUEST", message: "Pick a schedule or a job" });
    return runSchedule(ctx.db, input.schedule as Schedule, "manual");
  }),
});
