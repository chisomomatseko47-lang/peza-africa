// TikTok: read-only account insights and catalogue status through the official
// TikTok API for Business (business-api.tiktok.com, v1.3). Server-side only.
//
// Needs an access token issued through TikTok's OAuth for the Peza business account.
// Only GET endpoints are called: nothing is posted. Field names are configurable
// because TikTok changes them; a rejected field is reported with TikTok's own message.

type Fetch = typeof fetch;
type Env = NodeJS.ProcessEnv;

export const TIKTOK_BASE = "https://business-api.tiktok.com/open_api/v1.3";
export const TIKTOK_DEFAULT_FIELDS = ["followers_count", "profile_views", "video_views", "likes", "comments", "shares"];

export interface TikTokConfig { token: string | null; businessId: string | null; bcId: string | null; catalogId: string | null; fields: string[] }

export function tiktokConfig(env: Env = process.env): TikTokConfig {
  return {
    token: env.TIKTOK_ACCESS_TOKEN?.trim() || null,
    businessId: env.TIKTOK_BUSINESS_ID?.trim() || null,
    bcId: env.TIKTOK_BC_ID?.trim() || null,
    catalogId: env.TIKTOK_CATALOG_ID?.trim() || null,
    fields: env.TIKTOK_ACCOUNT_FIELDS?.trim() ? env.TIKTOK_ACCOUNT_FIELDS.split(",").map((s) => s.trim()).filter(Boolean) : TIKTOK_DEFAULT_FIELDS,
  };
}

export function tiktokMissing(env: Env = process.env): { account: string[]; catalog: string[] } {
  const c = tiktokConfig(env);
  const token = c.token ? [] : ["TIKTOK_ACCESS_TOKEN"];
  return {
    account: [...token, ...(c.businessId ? [] : ["TIKTOK_BUSINESS_ID"])],
    catalog: [...token, ...(c.bcId ? [] : ["TIKTOK_BC_ID"]), ...(c.catalogId ? [] : ["TIKTOK_CATALOG_ID"])],
  };
}

export class TikTokApiError extends Error {
  readonly code?: number;
  constructor(message: string, code?: number) { super(message); this.code = code; }
}

export async function tiktokGet<T>(c: TikTokConfig, path: string, params: Record<string, string>, f: Fetch = fetch): Promise<T> {
  if (!c.token) throw new TikTokApiError("TIKTOK_ACCESS_TOKEN is not set");
  const res = await f(`${TIKTOK_BASE}/${path}?${new URLSearchParams(params).toString()}`, { headers: { "Access-Token": c.token } });
  const body = (await res.json().catch(() => ({}))) as { code?: number; message?: string; data?: T };
  // TikTok answers HTTP 200 with a non-zero code on errors.
  if (!res.ok || body.code !== 0) throw new TikTokApiError(`TikTok API: ${(body.message ?? `HTTP ${res.status}`).slice(0, 240)}`, body.code);
  return body.data as T;
}

export interface TikTokInsights { values: { metric: string; date: string; value: number }[]; profile: Record<string, number | string> }

/** Daily account metrics for [start, end] (YYYY-MM-DD). Non-numeric or missing values are skipped, not zeroed. */
export async function fetchTikTokAccount(start: string, end: string, env: Env = process.env, f: Fetch = fetch): Promise<TikTokInsights> {
  const c = tiktokConfig(env);
  if (!c.businessId) throw new TikTokApiError("TIKTOK_BUSINESS_ID is not set");
  const data = await tiktokGet<Record<string, unknown> & { metrics?: Record<string, unknown>[] }>(c, "business/get/", {
    business_id: c.businessId, start_date: start, end_date: end, fields: JSON.stringify(["username", "display_name", ...c.fields]),
  }, f);
  const out: TikTokInsights = { values: [], profile: {} };
  for (const k of ["username", "display_name"]) if (typeof data[k] === "string") out.profile[k] = data[k] as string;
  for (const k of c.fields) if (typeof data[k] === "number") out.profile[k] = data[k] as number;
  for (const m of data.metrics ?? []) {
    const date = typeof m.date === "string" ? m.date.slice(0, 10) : null;
    if (!date) continue;
    for (const k of c.fields) if (typeof m[k] === "number") out.values.push({ metric: k, date, value: m[k] as number });
  }
  return out;
}

export async function fetchTikTokCatalog(env: Env = process.env, f: Fetch = fetch): Promise<{ catalogId: string; name: string | null; productCount: number | null; detail: Record<string, unknown> }> {
  const c = tiktokConfig(env);
  if (!c.bcId || !c.catalogId) throw new TikTokApiError("TIKTOK_BC_ID and TIKTOK_CATALOG_ID must be set");
  const cat = await tiktokGet<{ list?: { catalog_id: string; catalog_name?: string; catalog_conf?: Record<string, unknown> }[] }>(c, "catalog/get/", { bc_id: c.bcId, catalog_id: c.catalogId }, f);
  const first = cat.list?.[0];
  let productCount: number | null = null;
  const detail: Record<string, unknown> = { conf: first?.catalog_conf ?? null };
  try {
    const p = await tiktokGet<{ page_info?: { total_number?: number } }>(c, "catalog/product/get/", { bc_id: c.bcId, catalog_id: c.catalogId, page: "1", page_size: "1" }, f);
    productCount = typeof p.page_info?.total_number === "number" ? p.page_info.total_number : null;
  } catch (e) { detail.productsError = e instanceof Error ? e.message : String(e); }
  return { catalogId: c.catalogId, name: first?.catalog_name ?? null, productCount, detail };
}

export async function checkTikTok(env: Env = process.env, f: Fetch = fetch): Promise<{ ok: boolean; detail: string }> {
  try {
    const c = tiktokConfig(env);
    if (!c.businessId) return { ok: false, detail: "TIKTOK_BUSINESS_ID is not set" };
    const d = await tiktokGet<{ username?: string; display_name?: string }>(c, "business/get/", { business_id: c.businessId, fields: JSON.stringify(["username", "display_name"]) }, f);
    return { ok: true, detail: `Connected to @${d.username ?? d.display_name ?? c.businessId}` };
  } catch (e) { return { ok: false, detail: e instanceof Error ? e.message : "error" }; }
}
