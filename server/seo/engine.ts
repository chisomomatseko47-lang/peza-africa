// SEO automation engine: the jobs behind the daily, weekly and monthly cron runs.
// Every run is recorded in seo_job_runs (UTC timestamps; periods in Africa/Lusaka).
// Jobs research, audit, draft and report. Nothing here publishes or edits live content.

import { sql, type SQL } from "drizzle-orm";
import { parseRefLabel } from "../../shared/attribution.js";
import { SEO_CATEGORIES } from "../../shared/seoCategories.js";
import { SITE, isDemo } from "../lib/seo.js";
import { rows, seoInstalled, type Db } from "./db.js";
import { runTechnicalAudit } from "./audit.js";
import { parseServiceAccount } from "./google.js";
import { fetchSearchAnalytics } from "./searchConsole.js";
import { runPageSpeed } from "./pagespeed.js";
import { aggregateQueries, classifyIntent, conversionRelevance, opportunityScore, seedKeywords } from "./keywords.js";
import { aiDescription, templateProposal, type ProductFacts } from "./productSeo.js";
import { productDrafts, profileDrafts } from "./social.js";
import { RESEARCH_RULES, geminiConfigured, geminiJson, geminiModel } from "./gemini.js";
import { catalogStatus, gscIndexStatus, pullGa4, socialInsights } from "./connectorJobs.js";

export type Trigger = "cron" | "manual";
export interface JobOutcome { status?: "ok" | "partial" | "skipped"; summary: Record<string, unknown> }
type Env = NodeJS.ProcessEnv;

const LUSAKA_OFFSET_MS = 2 * 60 * 60 * 1000; // Africa/Lusaka is UTC+2 all year (no daylight saving)
export const lusakaDate = (d = new Date()) => new Date(d.getTime() + LUSAKA_OFFSET_MS).toISOString().slice(0, 10);
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const SALES = sql`('paid','processing','shipped','delivered')`;

export async function runJob(db: Db, job: string, trigger: Trigger, fn: () => Promise<JobOutcome>): Promise<{ job: string; status: string; summary?: Record<string, unknown>; error?: string }> {
  const [run] = await rows<{ id: number }>(db, sql`insert into seo_job_runs (job, trigger) values (${job}, ${trigger}) returning id`);
  try {
    const out = await fn();
    const status = out.status ?? "ok";
    await db.execute(sql`update seo_job_runs set status = ${status}, finished_at = now(), summary = ${JSON.stringify(out.summary)}::jsonb where id = ${run.id}`);
    return { job, status, summary: out.summary };
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    console.error(`[seo] ${job} failed:`, msg);
    await db.execute(sql`update seo_job_runs set status = 'failed', finished_at = now(), error = ${msg} where id = ${run.id}`);
    return { job, status: "failed", error: msg };
  }
}

const values = (list: SQL[]) => sql.join(list, sql`, `);
// drizzle expands a JS array into a list of parameters, so build Postgres arrays explicitly.
const textArray = (items: string[]) => sql`array[${sql.join(items.map((i) => sql`${i}`), sql`, `)}]::text[]`;

// ------------------------------------------------------------------ technical

export async function technicalAudit(db: Db, opts: { base?: string; fetchImpl?: typeof fetch; budgetMs?: number } = {}): Promise<JobOutcome> {
  const result = await runTechnicalAudit({ base: opts.base ?? SITE, fetchImpl: opts.fetchImpl, deadline: Date.now() + (opts.budgetMs ?? 18_000) });
  const [audit] = await rows<{ id: number }>(db, sql`insert into seo_audits (finished_at, pages_checked, score, summary) values (now(), ${result.pagesChecked}, ${result.score}, ${JSON.stringify({ ...result.summary, truncated: result.truncated })}::jsonb) returning id`);
  const issues = result.issues.slice(0, 800);
  for (let i = 0; i < issues.length; i += 200) {
    const chunk = issues.slice(i, i + 200).map((x) => sql`(${audit.id}, ${x.url.slice(0, 500)}, ${x.code}, ${x.severity}, ${x.message.slice(0, 500)}, ${JSON.stringify(x.detail ?? {})}::jsonb)`);
    await db.execute(sql`insert into seo_issues (audit_id, url, code, severity, message, detail) values ${values(chunk)}`);
  }
  return { status: result.truncated ? "partial" : "ok", summary: { auditId: audit.id, score: result.score, pages: result.pagesChecked, issues: result.issues.length, ...result.summary } };
}

export async function cwvBaseline(db: Db, env: Env = process.env): Promise<JobOutcome> {
  if (!env.PAGESPEED_API_KEY) return { status: "skipped", summary: { reason: "PAGESPEED_API_KEY is not set" } };
  const [product] = await rows<{ id: number }>(db, sql`select id from products where is_active and stock > 0 and coalesce(slug,'') not like 'demo-%' order by id limit 1`);
  const urls = [`${SITE}/`, `${SITE}/electronics`, ...(product ? [`${SITE}/product/${product.id}`] : [])];
  const results = await Promise.allSettled(urls.map((u) => runPageSpeed(u, "mobile", env)));
  let ok = 0;
  for (const r of results) {
    if (r.status !== "fulfilled") continue;
    ok++;
    const v = r.value;
    await db.execute(sql`insert into seo_cwv_runs (url, strategy, performance, seo, accessibility, lcp_ms, cls, tbt_ms, field_data)
      values (${v.url}, ${v.strategy}, ${v.performance}, ${v.seo}, ${v.accessibility}, ${v.lcpMs}, ${v.cls}, ${v.tbtMs}, ${v.fieldData ? JSON.stringify(v.fieldData) : null}::jsonb)`);
  }
  return { status: ok === urls.length ? "ok" : ok ? "partial" : "skipped", summary: { measured: ok, of: urls.length, errors: results.filter((r) => r.status === "rejected").map((r) => String((r as PromiseRejectedResult).reason?.message ?? r)).slice(0, 3) } };
}

// ---------------------------------------------------------- search console

export async function pullSearchConsole(db: Db, env: Env = process.env, fetchImpl?: typeof fetch): Promise<JobOutcome> {
  if (!parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON)) return { status: "skipped", summary: { reason: "Search Console is not connected (GOOGLE_SERVICE_ACCOUNT_JSON missing)" } };
  const endDate = addDays(lusakaDate(), -3); // Search Console data settles after ~2-3 days
  const startDate = addDays(endDate, -6);
  const data = await fetchSearchAnalytics({ startDate, endDate, env, fetchImpl });
  for (let i = 0; i < data.length; i += 400) {
    const chunk = data.slice(i, i + 400).map((r) => sql`(${r.date}::date, ${r.query.slice(0, 500)}, ${r.page.slice(0, 1000)}, ${r.clicks}, ${r.impressions}, ${r.ctr}, ${r.position}, 'gsc')`);
    await db.execute(sql`insert into seo_search_snapshots (date, query, page, clicks, impressions, ctr, position, source) values ${values(chunk)}
      on conflict (date, query, page) do update set clicks = excluded.clicks, impressions = excluded.impressions, ctr = excluded.ctr, position = excluded.position`);
  }
  return { summary: { startDate, endDate, rows: data.length } };
}

export async function syncKeywordsFromSearchConsole(db: Db): Promise<JobOutcome> {
  const raw = await rows<{ query: string; page: string; clicks: number; impressions: number; position: number }>(db, sql`
    select query, page, sum(clicks)::int as clicks, sum(impressions)::int as impressions,
      case when sum(impressions) > 0 then sum(position * impressions) / sum(impressions) else 0 end::float8 as position
    from seo_search_snapshots where date >= current_date - 28 group by query, page`);
  if (!raw.length) return { status: "skipped", summary: { reason: "No Search Console data yet" } };
  const agg = aggregateQueries(raw);
  for (const k of agg) {
    const intent = classifyIntent(k.query);
    const score = opportunityScore({ impressions: k.impressions, clicks: k.clicks, position: k.position, intent });
    const target = k.topPage ? k.topPage.replace(SITE, "") || "/" : null;
    await db.execute(sql`insert into seo_keywords (keyword, intent, target_url, position, impressions, clicks, opportunity_score, conversion_relevance, source, confidence, last_updated)
      values (${k.query.slice(0, 200)}, ${intent}, ${target}, ${k.position}, ${k.impressions}, ${k.clicks}, ${score}, ${conversionRelevance(intent)}, 'gsc', 'verified', now())
      on conflict (keyword) do update set position = excluded.position, impressions = excluded.impressions, clicks = excluded.clicks,
        opportunity_score = excluded.opportunity_score, target_url = coalesce(seo_keywords.target_url, excluded.target_url),
        source = case when seo_keywords.source = 'manual' then 'manual' else 'gsc' end, confidence = 'verified', last_updated = now()`);
  }
  return { summary: { keywords: agg.length } };
}

// ---------------------------------------------------------------- keywords

export async function seedCatalogKeywords(db: Db): Promise<JobOutcome> {
  const cats = await rows<{ slug: string; name: string }>(db, sql`select slug, name from categories where is_active order by sort_order`);
  const products = await rows<{ id: number; name: string; categorySlug: string | null; slug: string | null }>(db, sql`
    select id, name, category_slug as "categorySlug", slug from products where is_active and stock > 0 order by id limit 500`);
  const seeds = seedKeywords(
    cats.map((c) => ({ slug: c.slug, name: SEO_CATEGORIES[c.slug] ?? c.name, path: SEO_CATEGORIES[c.slug] ? `/${c.slug}` : `/shop?cat=${c.slug}` })),
    products.filter((p) => !isDemo(p)),
  );
  let added = 0;
  for (const s of seeds) {
    const [cluster] = await rows<{ id: number }>(db, sql`insert into seo_keyword_clusters (name, type) values (${s.clusterName}, ${s.clusterType})
      on conflict (name) do update set type = seo_keyword_clusters.type returning id`);
    const r = await rows<{ id: number }>(db, sql`insert into seo_keywords (keyword, intent, cluster_id, target_url, conversion_relevance, source, confidence, notes)
      values (${s.keyword}, ${s.intent}, ${cluster.id}, ${s.targetUrl}, ${conversionRelevance(s.intent)}, ${s.source}, ${s.confidence}, ${s.notes ?? null})
      on conflict (keyword) do update set cluster_id = coalesce(seo_keywords.cluster_id, excluded.cluster_id) returning id`);
    added += r.length;
  }
  return { summary: { seeds: seeds.length, upserted: added } };
}

/** Gemini suggests long-tail phrasings. Stored as hypotheses without any metrics. */
export async function expandKeywordsWithGemini(db: Db, env: Env = process.env): Promise<JobOutcome> {
  if (!geminiConfigured(env)) return { status: "skipped", summary: { reason: "GEMINI_API_KEY is not set" } };
  const cats = await rows<{ name: string; slug: string }>(db, sql`select name, slug from categories where is_active order by sort_order limit 15`);
  const out = await geminiJson<{ keywords?: { keyword: string; category?: string }[] }>(RESEARCH_RULES,
    `List up to 30 search phrases Zambian shoppers might type into Google, TikTok or Facebook when looking for these product categories: ${cats.map((c) => c.name).join(", ")}.
Prefer long-tail and local phrasing (Kwacha, Lusaka, Copperbelt, cash on delivery). Do not include search volumes. Return {"keywords":[{"keyword":"...","category":"..."}]}.`, { env, maxTokens: 1500 });
  const list = (out?.keywords ?? []).filter((k) => typeof k.keyword === "string" && k.keyword.length > 3 && k.keyword.length < 100).slice(0, 30);
  let added = 0;
  for (const k of list) {
    const intent = classifyIntent(k.keyword);
    const r = await rows<{ id: number }>(db, sql`insert into seo_keywords (keyword, intent, conversion_relevance, source, confidence, notes)
      values (${k.keyword.toLowerCase().trim()}, ${intent}, ${conversionRelevance(intent)}, 'gemini', 'hypothesis', ${`Suggested by ${geminiModel(env)}; validate volume in Keyword Planner or Search Console`})
      on conflict (keyword) do nothing returning id`);
    added += r.length;
  }
  return { status: out ? "ok" : "partial", summary: { suggested: list.length, added } };
}

// ---------------------------------------------------------- WhatsApp → orders

/** Ties WhatsApp orders to the visit whose ref code the shopper sent us. */
export async function linkWhatsAppOrders(db: Db): Promise<JobOutcome> {
  const msgs = await rows<{ phone: string; body: string; createdAt: Date }>(db, sql`
    select phone, body, created_at as "createdAt" from wa_messages where direction in ('in', 'inbound') and created_at >= now() - interval '14 days' and body like '%PZ-%'`);
  let linked = 0, refs = 0;
  for (const m of msgs) {
    const ref = parseRefLabel(m.body);
    if (!ref) continue;
    refs++;
    const [session] = await rows<{ id: string }>(db, sql`select id from attribution_sessions where ref_code = ${ref.refCode}`);
    if (!session) continue;
    const digits = m.phone.replace(/\D/g, "");
    const r = await rows<{ order_id: number }>(db, sql`
      insert into order_attribution (order_id, session_id, method)
      select o.id, ${session.id}::uuid, 'wa_ref' from orders o
      where o.channel = 'whatsapp' and regexp_replace(coalesce(o.wa_phone, ''), '\\D', '', 'g') = ${digits}
        and o.created_at between ${m.createdAt} and ${m.createdAt}::timestamptz + interval '7 days'
        and not exists (select 1 from order_attribution a where a.order_id = o.id)
      returning order_id`);
    linked += r.length;
  }
  return { summary: { messagesWithRef: refs, ordersLinked: linked } };
}

// ---------------------------------------------------------- competitors

export async function monitorCompetitors(db: Db, fetchImpl: typeof fetch = fetch): Promise<JobOutcome> {
  const comps = await rows<{ id: number; url: string }>(db, sql`select id, url from seo_competitors where url is not null order by id limit 10`);
  if (!comps.length) return { status: "skipped", summary: { reason: "No competitors added yet" } };
  let checked = 0;
  await Promise.all(comps.map(async (c) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    try {
      const res = await fetchImpl(c.url, { signal: ctl.signal, headers: { "user-agent": "Mozilla/5.0 (compatible; PezaSEOAudit/1.0)" } });
      const html = (await res.text()).slice(0, 300_000);
      const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim().slice(0, 300) ?? null;
      const desc = /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)/i.exec(html)?.[1]?.slice(0, 500) ?? null;
      const schema = [...html.matchAll(/"@type"\s*:\s*"([A-Za-z]+)"/g)].map((m) => m[1]);
      await db.execute(sql`insert into seo_competitor_observations (competitor_id, url, kind, detail, source)
        values (${c.id}, ${c.url}, 'page_check', ${JSON.stringify({ status: res.status, title, description: desc, schemaTypes: [...new Set(schema)].slice(0, 15) })}::jsonb, 'homepage_fetch')`);
      checked++;
    } catch { /* unreachable sites are simply not recorded */ } finally { clearTimeout(t); }
  }));
  return { status: checked === comps.length ? "ok" : "partial", summary: { competitors: comps.length, checked } };
}

// ---------------------------------------------------------- product SEO

export async function proposeProductSeo(db: Db, env: Env = process.env, limit = 12): Promise<JobOutcome> {
  const products = await rows<ProductFacts>(db, sql`
    select p.id, p.name, p.description, p.price, p.compare_price as "comparePrice", p.image, p.stock, p.category_slug as "categorySlug", c.name as "categoryName", p.vendor, p.slug
    from products p left join categories c on c.slug = p.category_slug
    where p.is_active and p.stock > 0 and coalesce(p.slug, '') not like 'demo-%'
      and not exists (select 1 from seo_approvals a where a.kind = 'product_seo' and a.target_id = p.id::text and a.status in ('pending', 'approved'))
      and not exists (select 1 from seo_product_overrides o where o.product_id = p.id)
    order by p.id limit ${limit}`);
  let created = 0, aiUsed = 0, aiRejected = 0;
  for (const p of products) {
    if (p.categorySlug && SEO_CATEGORIES[p.categorySlug]) p.categoryName = SEO_CATEGORIES[p.categorySlug];
    const related = await rows<{ id: number; name: string }>(db, sql`select id, name from products where is_active and stock > 0 and id <> ${p.id} and category_slug = ${p.categorySlug} and coalesce(slug,'') not like 'demo-%' order by id limit 4`);
    const clusters = await rows<{ name: string }>(db, sql`select distinct c.name from seo_keywords k join seo_keyword_clusters c on c.id = k.cluster_id where k.target_url = ${`/product/${p.id}`} or c.name = ${p.categoryName ?? ""} limit 5`);
    const proposal = templateProposal(p, related, clusters.map((c) => c.name));
    let generatedBy = "template";
    if ((p.description ?? "").length < 80) {
      const ai = await aiDescription(p, env);
      if (ai && "text" in ai) { proposal.description = ai.text; proposal.descriptionNote = "Draft built only from the listed facts. Check with the seller before approving."; generatedBy = `gemini:${ai.model}`; aiUsed++; }
      else if (ai && "rejected" in ai) { proposal.descriptionNote = `AI draft discarded: it added ${ai.rejected.join(", ")}.`; aiRejected++; }
    }
    await db.execute(sql`insert into seo_approvals (kind, platform, target_type, target_id, title, proposed, current, rationale, generated_by)
      values ('product_seo', 'google', 'product', ${String(p.id)}, ${`SEO for ${p.name}`.slice(0, 200)}, ${JSON.stringify(proposal)}::jsonb,
        ${JSON.stringify({ name: p.name, description: p.description, price: p.price, stock: p.stock })}::jsonb,
        ${"Title, description and structured data follow the product facts; nothing is published until approved."}, ${generatedBy})`);
    created++;
  }
  return { summary: { proposals: created, aiDescriptions: aiUsed, aiRejected } };
}

// ---------------------------------------------------------- social + content

export async function socialDraftsJob(db: Db, limit = 3): Promise<JobOutcome> {
  const campaign = `organic_${lusakaDate().slice(0, 7).replace("-", "_")}`;
  // Best sellers first (real orders), then the newest real products.
  const products = await rows<{ id: number; name: string; price: string; categoryName: string | null; categorySlug: string | null; vendor: string; stock: number }>(db, sql`
    select p.id, p.name, p.price, c.name as "categoryName", p.category_slug as "categorySlug", p.vendor, p.stock
    from products p left join categories c on c.slug = p.category_slug
    left join (select oi.product_id, sum(oi.quantity) q from order_items oi join orders o on o.id = oi.order_id where o.status in ${SALES} and o.created_at >= now() - interval '60 days' group by 1) s on s.product_id = p.id
    where p.is_active and p.stock > 0 and coalesce(p.slug,'') not like 'demo-%'
      and not exists (select 1 from seo_approvals a where a.kind = 'social_post' and a.target_id = p.id::text and a.created_at >= now() - interval '30 days')
    order by s.q desc nulls last, p.id desc limit ${limit}`);
  let created = 0;
  const insert = async (d: ReturnType<typeof productDrafts>[number], targetId: string | null) => {
    await db.execute(sql`insert into seo_approvals (kind, platform, target_type, target_id, title, proposed, rationale, generated_by)
      values ('social_post', ${d.platform}, ${targetId ? "product" : "profile"}, ${targetId}, ${d.title.slice(0, 200)}, ${JSON.stringify({ kind: d.kind, ...d.body })}::jsonb, ${d.rationale}, 'template')`);
    created++;
  };
  for (const p of products) for (const d of productDrafts({ ...p, categoryName: (p.categorySlug && SEO_CATEGORIES[p.categorySlug]) || p.categoryName }, campaign)) await insert(d, String(p.id));
  const [hasProfiles] = await rows<{ n: number }>(db, sql`select count(*)::int as n from seo_approvals where kind = 'social_post' and target_type = 'profile' and status in ('pending','approved','applied')`);
  if (!hasProfiles?.n) {
    const cats = await rows<{ slug: string; name: string }>(db, sql`select distinct c.slug, c.name from categories c join products p on p.category_slug = c.slug where c.is_active and p.is_active and coalesce(p.slug,'') not like 'demo-%' limit 6`);
    for (const d of profileDrafts({ categories: cats.map((c) => SEO_CATEGORIES[c.slug] ?? c.name) })) await insert(d, null);
  }
  return { summary: { products: products.length, drafts: created, campaign } };
}

const FAQ_SEEDS = [
  { title: "FAQ: How does cash on delivery work on Peza?", keywords: ["cash on delivery zambia"] },
  { title: "FAQ: How much is delivery in Zambia?", keywords: ["delivery cost zambia"] },
  { title: "FAQ: Can I order on WhatsApp?", keywords: ["order on whatsapp zambia"] },
  { title: "FAQ: How do I start selling on Peza?", keywords: ["sell online zambia"] },
];

export async function contentOpportunities(db: Db): Promise<JobOutcome> {
  let added = 0;
  // Informational searches we already show up for but have no article on.
  const gaps = await rows<{ keyword: string; impressions: number }>(db, sql`
    select k.keyword, coalesce(k.impressions,0) as impressions from seo_keywords k
    where k.intent = 'informational' and k.source = 'gsc' and coalesce(k.impressions,0) >= 10
      and not exists (select 1 from seo_content_opportunities o where k.keyword = any(o.keywords))
    order by k.impressions desc limit 10`);
  for (const g of gaps) {
    await db.execute(sql`insert into seo_content_opportunities (title, platform, kind, keywords, rationale, source)
      values (${`Story: answer "${g.keyword}"`}, 'google', 'story', ${textArray([g.keyword])}, ${`${g.impressions} Search Console impressions in 28 days and no article yet`}, 'gsc')`);
    added++;
  }
  for (const f of FAQ_SEEDS) {
    const r = await rows<{ id: number }>(db, sql`insert into seo_content_opportunities (title, platform, kind, keywords, rationale, source)
      select ${f.title}, 'ai_search', 'faq', ${textArray(f.keywords)}, 'Clear, factual answers help Google and AI assistants describe Peza correctly. Use only published facts.', 'playbook'
      where not exists (select 1 from seo_content_opportunities where title = ${f.title}) returning id`);
    added += r.length;
  }
  return { summary: { added } };
}

// ---------------------------------------------------------- reports

export interface ReportBody {
  period: string; start: string; end: string; generatedAt: string;
  searchConsole: { clicks: number; impressions: number; ctr: number | null; position: number | null; prevClicks: number; prevImpressions: number; topQueries: { query: string; clicks: number; impressions: number; position: number }[] } | null;
  sessionsByChannel: { channel: string; sessions: number }[];
  revenueByChannel: { channel: string; orders: number; revenue: number }[];
  orders: { total: number; attributed: number; revenue: number; organicOrders: number; organicRevenue: number };
  audit: { score: number | null; critical: number; high: number } | null;
  approvalsPending: number; jobsFailed: number;
  recommendations: string[];
}

export async function buildReport(db: Db, period: "weekly" | "monthly", env: Env = process.env, endDate = addDays(lusakaDate(), -1)): Promise<ReportBody> {
  const days = period === "weekly" ? 7 : 30;
  const start = addDays(endDate, -(days - 1));
  const prevStart = addDays(start, -days), prevEnd = addDays(start, -1);
  // Lusaka-day boundaries expressed in UTC.
  const from = `${start}T00:00:00+02:00`, to = `${addDays(endDate, 1)}T00:00:00+02:00`;
  const [g] = await rows<{ clicks: number; impressions: number; pos: number | null }>(db, sql`select coalesce(sum(clicks),0)::int as clicks, coalesce(sum(impressions),0)::int as impressions,
    case when sum(impressions) > 0 then (sum(position*impressions)/sum(impressions))::float8 end as pos from seo_search_snapshots where date between ${start}::date and ${endDate}::date`);
  const [gp] = await rows<{ clicks: number; impressions: number }>(db, sql`select coalesce(sum(clicks),0)::int as clicks, coalesce(sum(impressions),0)::int as impressions from seo_search_snapshots where date between ${prevStart}::date and ${prevEnd}::date`);
  const topQueries = await rows<{ query: string; clicks: number; impressions: number; position: number }>(db, sql`select query, sum(clicks)::int as clicks, sum(impressions)::int as impressions,
    round((sum(position*impressions)/nullif(sum(impressions),0))::numeric, 1)::float8 as position from seo_search_snapshots where date between ${start}::date and ${endDate}::date group by query order by clicks desc, impressions desc limit 10`);
  const gscConnected = !!parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const sessionsByChannel = await rows<{ channel: string; sessions: number }>(db, sql`select channel_group as channel, count(*)::int as sessions from attribution_sessions where started_at >= ${from}::timestamptz and started_at < ${to}::timestamptz group by 1 order by 2 desc`);
  const revenueByChannel = await rows<{ channel: string; orders: number; revenue: number }>(db, sql`select coalesce(s.channel_group, 'unattributed') as channel, count(*)::int as orders, coalesce(sum(o.total),0)::float8 as revenue
    from orders o left join order_attribution a on a.order_id = o.id left join attribution_sessions s on s.id = a.session_id
    where o.status in ${SALES} and o.created_at >= ${from}::timestamptz and o.created_at < ${to}::timestamptz group by 1 order by 3 desc`);
  const [audit] = await rows<{ score: number; id: number }>(db, sql`select id, score from seo_audits order by id desc limit 1`);
  const sev = audit ? await rows<{ severity: string; n: number }>(db, sql`select severity, count(*)::int as n from seo_issues where audit_id = ${audit.id} group by 1`) : [];
  const codes = audit ? await rows<{ code: string; n: number }>(db, sql`select code, count(*)::int as n from seo_issues where audit_id = ${audit.id} group by 1 order by 2 desc`) : [];
  const [pending] = await rows<{ n: number }>(db, sql`select count(*)::int as n from seo_approvals where status = 'pending'`);
  const [failed] = await rows<{ n: number }>(db, sql`select count(*)::int as n from seo_job_runs where status = 'failed' and started_at >= ${from}::timestamptz`);
  const striking = await rows<{ keyword: string; position: number; impressions: number }>(db, sql`select keyword, position::float8, impressions from seo_keywords where source = 'gsc' and position between 4 and 20 order by opportunity_score desc nulls last limit 5`);
  const [photos] = await rows<{ n: number }>(db, sql`select count(*)::int as n from products where is_active and stock > 0 and coalesce(slug,'') not like 'demo-%' and real_photo is null`);

  const total = revenueByChannel.reduce((s, r) => s + r.orders, 0);
  const revenue = revenueByChannel.reduce((s, r) => s + r.revenue, 0);
  const organic = revenueByChannel.find((r) => r.channel === "organic_search");
  const recommendations: string[] = [];
  if (!gscConnected) recommendations.push("Connect Google Search Console (service account + GSC_SITE_URL) so keyword and click data are real.");
  if (!env.PAGESPEED_API_KEY) recommendations.push("Add a PAGESPEED_API_KEY so Core Web Vitals are measured monthly.");
  if (!env.VITE_GA4_MEASUREMENT_ID) recommendations.push("Create a GA4 property and set VITE_GA4_MEASUREMENT_ID to send shop events to Google Analytics.");
  for (const c of codes.slice(0, 3)) recommendations.push(`Fix technical issue "${c.code.replace(/_/g, " ")}" on ${c.n} URL(s).`);
  for (const s of striking.slice(0, 3)) recommendations.push(`"${s.keyword}" sits at position ${s.position.toFixed(1)} with ${s.impressions} impressions: improve its page title, copy and internal links.`);
  if (photos?.n) recommendations.push(`${photos.n} live product(s) have no real photo. Real photos are needed for Merchant Center, Meta and TikTok catalogues.`);
  if ((pending?.n ?? 0) > 0) recommendations.push(`${pending.n} draft(s) are waiting for approval.`);
  return {
    period, start, end: endDate, generatedAt: new Date().toISOString(),
    searchConsole: gscConnected ? { clicks: g.clicks, impressions: g.impressions, ctr: g.impressions ? g.clicks / g.impressions : null, position: g.pos, prevClicks: gp.clicks, prevImpressions: gp.impressions, topQueries } : null,
    sessionsByChannel, revenueByChannel,
    orders: { total, attributed: revenueByChannel.filter((r) => r.channel !== "unattributed").reduce((s, r) => s + r.orders, 0), revenue, organicOrders: organic?.orders ?? 0, organicRevenue: organic?.revenue ?? 0 },
    audit: audit ? { score: audit.score, critical: sev.find((s) => s.severity === "critical")?.n ?? 0, high: sev.find((s) => s.severity === "high")?.n ?? 0 } : null,
    approvalsPending: pending?.n ?? 0, jobsFailed: failed?.n ?? 0, recommendations,
  };
}

export async function saveReport(db: Db, period: "weekly" | "monthly", env: Env = process.env): Promise<JobOutcome> {
  const body = await buildReport(db, period, env);
  await db.execute(sql`insert into seo_reports (period, period_start, period_end, body) values (${period}, ${body.start}::date, ${body.end}::date, ${JSON.stringify(body)}::jsonb)
    on conflict (period, period_start) do update set body = excluded.body, period_end = excluded.period_end, created_at = now()`);
  return { summary: { start: body.start, end: body.end, recommendations: body.recommendations.length } };
}

// ---------------------------------------------------------- schedules

export const SCHEDULES = {
  daily: ["technical_audit", "search_console_pull", "keyword_sync", "whatsapp_order_links", "competitor_monitor"],
  // Own cron so the daily run stays inside the 30-second function limit.
  sync: ["gsc_index_status", "ga4_pull", "social_insights"],
  weekly: ["keyword_seed", "keyword_research", "product_seo_proposals", "social_drafts", "content_opportunities", "catalog_status", "weekly_report"],
  monthly: ["core_web_vitals", "monthly_report"],
} as const;
export type Schedule = keyof typeof SCHEDULES;
export type JobName = (typeof SCHEDULES)[Schedule][number];

export function jobFn(db: Db, name: JobName, env: Env = process.env): () => Promise<JobOutcome> {
  switch (name) {
    case "technical_audit": return () => technicalAudit(db);
    case "search_console_pull": return () => pullSearchConsole(db, env);
    case "keyword_sync": return () => syncKeywordsFromSearchConsole(db);
    case "gsc_index_status": return () => gscIndexStatus(db, env);
    case "ga4_pull": return () => pullGa4(db, env);
    case "social_insights": return () => socialInsights(db, env);
    case "catalog_status": return () => catalogStatus(db, env);
    case "whatsapp_order_links": return () => linkWhatsAppOrders(db);
    case "competitor_monitor": return () => monitorCompetitors(db);
    case "keyword_seed": return () => seedCatalogKeywords(db);
    case "keyword_research": return () => expandKeywordsWithGemini(db, env);
    case "product_seo_proposals": return () => proposeProductSeo(db, env);
    case "social_drafts": return () => socialDraftsJob(db);
    case "content_opportunities": return () => contentOpportunities(db);
    case "weekly_report": return () => saveReport(db, "weekly", env);
    case "core_web_vitals": return () => cwvBaseline(db, env);
    case "monthly_report": return () => saveReport(db, "monthly", env);
  }
}

export async function runSchedule(db: Db, schedule: Schedule, trigger: Trigger = "cron", env: Env = process.env) {
  if (!(await seoInstalled(db))) return { schedule, skipped: "SEO tables are not installed (apply db/migrations/0021_seo_engine.sql)" };
  const results = [];
  for (const name of SCHEDULES[schedule]) results.push(await runJob(db, name, trigger, jobFn(db, name, env)));
  return { schedule, lusakaDate: lusakaDate(), results };
}
