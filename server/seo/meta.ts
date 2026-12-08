// Meta (Facebook Page, Instagram professional account, Commerce catalogue): read-only
// insights through the official Graph API. Server-side only.
//
// Uses its own META_ACCESS_TOKEN (a Business Manager system-user token). It never reads
// the WhatsApp / Infobip credentials and cannot post anything: it only calls GET endpoints.
// Meta renames and retires insight metrics regularly, so metric lists are configurable
// and each metric is fetched on its own: a retired metric is reported with Meta's exact
// error instead of breaking the rest or being filled with a guess.

type Fetch = typeof fetch;
type Env = NodeJS.ProcessEnv;

export const META_DEFAULT_VERSION = "v23.0";
export const META_DEFAULT_PAGE_METRICS = ["page_post_engagements", "page_views_total", "page_daily_follows_unique"];
export const META_DEFAULT_IG_METRICS = ["reach", "views", "profile_views", "website_clicks", "accounts_engaged"];

const list = (raw: string | undefined, fallback: string[]) => (raw?.trim() ? raw.split(",").map((s) => s.trim()).filter(Boolean) : fallback);

export interface MetaConfig { token: string | null; version: string; pageId: string | null; igUserId: string | null; catalogId: string | null; pageMetrics: string[]; igMetrics: string[] }

export function metaConfig(env: Env = process.env): MetaConfig {
  return {
    token: env.META_ACCESS_TOKEN?.trim() || null,
    version: env.META_GRAPH_VERSION?.trim() || META_DEFAULT_VERSION,
    pageId: env.META_PAGE_ID?.trim() || null,
    igUserId: env.META_IG_USER_ID?.trim() || null,
    catalogId: env.META_CATALOG_ID?.trim() || null,
    pageMetrics: list(env.META_PAGE_METRICS, META_DEFAULT_PAGE_METRICS),
    igMetrics: list(env.META_IG_METRICS, META_DEFAULT_IG_METRICS),
  };
}

/** Exactly which settings are missing for each Meta feature. */
export function metaMissing(env: Env = process.env): { page: string[]; instagram: string[]; catalog: string[] } {
  const c = metaConfig(env);
  const token = c.token ? [] : ["META_ACCESS_TOKEN"];
  return {
    page: [...token, ...(c.pageId ? [] : ["META_PAGE_ID"])],
    instagram: [...token, ...(c.igUserId ? [] : ["META_IG_USER_ID"])],
    catalog: [...token, ...(c.catalogId ? [] : ["META_CATALOG_ID"])],
  };
}

export class MetaApiError extends Error {
  readonly status: number;
  readonly code?: number;
  constructor(message: string, status: number, code?: number) { super(message); this.status = status; this.code = code; }
}

export async function graphGet<T>(c: MetaConfig, path: string, params: Record<string, string>, f: Fetch = fetch): Promise<T> {
  if (!c.token) throw new MetaApiError("META_ACCESS_TOKEN is not set", 0);
  const qs = new URLSearchParams(params).toString();
  const res = await f(`https://graph.facebook.com/${c.version}/${path}${qs ? `?${qs}` : ""}`, { headers: { authorization: `Bearer ${c.token}` } });
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } } & T;
  if (!res.ok || body.error) throw new MetaApiError(`Meta API: ${(body.error?.message ?? `HTTP ${res.status}`).slice(0, 240)}`, res.status, body.error?.code);
  return body;
}

export interface InsightValue { metric: string; date: string; value: number }
export interface InsightResult { values: InsightValue[]; profile: Record<string, number | string>; errors: { metric: string; error: string }[] }

const day = (iso: string) => iso.slice(0, 10);
const unix = (date: string) => String(Math.floor(Date.parse(`${date}T00:00:00+02:00`) / 1000)); // Lusaka midnight
const prevDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Facebook Page: follower count plus daily insight metrics for [since, until] (Lusaka dates, inclusive). */
export async function fetchPageInsights(since: string, until: string, env: Env = process.env, f: Fetch = fetch): Promise<InsightResult> {
  const c = metaConfig(env);
  if (!c.pageId) throw new MetaApiError("META_PAGE_ID is not set", 0);
  const out: InsightResult = { values: [], profile: {}, errors: [] };
  const page = await graphGet<{ name?: string; followers_count?: number; fan_count?: number }>(c, c.pageId, { fields: "name,followers_count,fan_count" }, f);
  if (page.name) out.profile.name = page.name;
  if (typeof page.followers_count === "number") out.profile.followers_count = page.followers_count;
  if (typeof page.fan_count === "number") out.profile.fan_count = page.fan_count;
  for (const metric of c.pageMetrics) {
    try {
      const r = await graphGet<{ data?: { name: string; values?: { value: number | Record<string, number>; end_time?: string }[] }[] }>(c, `${c.pageId}/insights`, { metric, period: "day", since: unix(since), until: unix(nextDay(until)) }, f);
      for (const series of r.data ?? []) for (const v of series.values ?? []) {
        if (typeof v.value !== "number" || !v.end_time) continue; // breakdown objects are skipped, never summed into a guess
        // Page insights end_time marks the end of the day, so the value belongs to the day before it.
        out.values.push({ metric: series.name, date: prevDay(day(v.end_time)), value: v.value });
      }
    } catch (e) { out.errors.push({ metric, error: e instanceof Error ? e.message : String(e) }); }
  }
  return out;
}

/** Instagram professional account: profile counts plus one total per metric for a single Lusaka day. */
export async function fetchInstagramInsights(date: string, env: Env = process.env, f: Fetch = fetch): Promise<InsightResult> {
  const c = metaConfig(env);
  if (!c.igUserId) throw new MetaApiError("META_IG_USER_ID is not set", 0);
  const out: InsightResult = { values: [], profile: {}, errors: [] };
  const p = await graphGet<{ username?: string; followers_count?: number; media_count?: number }>(c, c.igUserId, { fields: "username,followers_count,media_count" }, f);
  if (p.username) out.profile.username = p.username;
  if (typeof p.followers_count === "number") out.profile.followers_count = p.followers_count;
  if (typeof p.media_count === "number") out.profile.media_count = p.media_count;
  for (const metric of c.igMetrics) {
    try {
      const r = await graphGet<{ data?: { name: string; total_value?: { value?: number } }[] }>(c, `${c.igUserId}/insights`, { metric, period: "day", metric_type: "total_value", since: unix(date), until: unix(nextDay(date)) }, f);
      for (const series of r.data ?? []) if (typeof series.total_value?.value === "number") out.values.push({ metric: series.name, date, value: series.total_value.value });
    } catch (e) { out.errors.push({ metric, error: e instanceof Error ? e.message : String(e) }); }
  }
  return out;
}

export interface CatalogStatus { catalogId: string; name: string | null; productCount: number | null; detail: Record<string, unknown> }

export async function fetchMetaCatalog(env: Env = process.env, f: Fetch = fetch): Promise<CatalogStatus> {
  const c = metaConfig(env);
  if (!c.catalogId) throw new MetaApiError("META_CATALOG_ID is not set", 0);
  const cat = await graphGet<{ id: string; name?: string; product_count?: number; vertical?: string }>(c, c.catalogId, { fields: "id,name,product_count,vertical" }, f);
  const detail: Record<string, unknown> = { vertical: cat.vertical ?? null };
  try {
    const feeds = await graphGet<{ data?: { id: string; name?: string; latest_upload?: { end_time?: string; error_count?: number; warning_count?: number } }[] }>(c, `${c.catalogId}/product_feeds`, { fields: "id,name,latest_upload{end_time,error_count,warning_count}" }, f);
    detail.feeds = (feeds.data ?? []).map((x) => ({ id: x.id, name: x.name ?? null, lastUpload: x.latest_upload?.end_time ?? null, errors: x.latest_upload?.error_count ?? null, warnings: x.latest_upload?.warning_count ?? null }));
  } catch (e) { detail.feedsError = e instanceof Error ? e.message : String(e); }
  return { catalogId: cat.id, name: cat.name ?? null, productCount: typeof cat.product_count === "number" ? cat.product_count : null, detail };
}

/** Proves the token works and says whose it is. */
export async function checkMeta(env: Env = process.env, f: Fetch = fetch): Promise<{ ok: boolean; detail: string }> {
  try {
    const me = await graphGet<{ id: string; name?: string }>(metaConfig(env), "me", { fields: "id,name" }, f);
    return { ok: true, detail: `Token belongs to ${me.name ?? me.id}` };
  } catch (e) { return { ok: false, detail: e instanceof Error ? e.message : "error" }; }
}
