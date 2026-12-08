// GA4 Data API (read-only): sessions, users, key events and revenue by source,
// medium, campaign and landing page. Revenue of record stays first-party (orders);
// GA4 revenue is kept only as a cross-check so nothing is counted twice.

import { googleAccessToken, SCOPES } from "./google.js";

type Fetch = typeof fetch;
export interface Ga4ChannelRow { channel: string; sessions: number; purchases: number; revenue: number }
export interface Ga4AcquisitionRow { date: string; source: string; medium: string; campaign: string; landingPage: string; sessions: number; users: number; keyEvents: number; purchases: number; revenue: number }

interface RunReportResponse { rows?: { dimensionValues: { value: string }[]; metricValues: { value: string }[] }[]; rowCount?: number }

export const ga4Property = (env: NodeJS.ProcessEnv = process.env) => env.GA4_PROPERTY_ID?.trim().replace(/^properties\//, "") || null;

async function runReport(body: Record<string, unknown>, env: NodeJS.ProcessEnv, f: Fetch): Promise<RunReportResponse> {
  const property = ga4Property(env);
  if (!property) throw new Error("GA4_PROPERTY_ID is not set");
  const token = await googleAccessToken([SCOPES.analytics], env, f);
  const res = await f(`https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(property)}:runReport`, {
    method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  if (!res.ok) {
    let reason = "";
    try { reason = ((await res.json()) as { error?: { message?: string } }).error?.message ?? ""; } catch { /* body not JSON */ }
    throw new Error(`GA4 report failed (${res.status})${reason ? `: ${reason.slice(0, 200)}` : ""}`);
  }
  return (await res.json()) as RunReportResponse;
}

export async function fetchGa4Channels(opts: { startDate: string; endDate: string; env?: NodeJS.ProcessEnv; fetchImpl?: Fetch }): Promise<Ga4ChannelRow[]> {
  const data = await runReport({
    dateRanges: [{ startDate: opts.startDate, endDate: opts.endDate }],
    dimensions: [{ name: "sessionDefaultChannelGroup" }],
    metrics: [{ name: "sessions" }, { name: "ecommercePurchases" }, { name: "purchaseRevenue" }],
  }, opts.env ?? process.env, opts.fetchImpl ?? fetch);
  return (data.rows ?? []).map((r) => ({ channel: r.dimensionValues[0].value, sessions: Number(r.metricValues[0].value), purchases: Number(r.metricValues[1].value), revenue: Number(r.metricValues[2].value) }));
}

const isoDate = (yyyymmdd: string) => (/^\d{8}$/.test(yyyymmdd) ? `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}` : yyyymmdd);

/** Daily acquisition rows, paged until GA4 says there are no more. */
export async function fetchGa4Acquisition(opts: { startDate: string; endDate: string; env?: NodeJS.ProcessEnv; fetchImpl?: Fetch; maxRows?: number }): Promise<Ga4AcquisitionRow[]> {
  const env = opts.env ?? process.env, f = opts.fetchImpl ?? fetch, max = opts.maxRows ?? 50_000, limit = 10_000;
  const out: Ga4AcquisitionRow[] = [];
  for (let offset = 0; offset < max; offset += limit) {
    const data = await runReport({
      dateRanges: [{ startDate: opts.startDate, endDate: opts.endDate }],
      dimensions: ["date", "sessionSource", "sessionMedium", "sessionCampaignName", "landingPage"].map((name) => ({ name })),
      metrics: ["sessions", "totalUsers", "keyEvents", "ecommercePurchases", "purchaseRevenue"].map((name) => ({ name })),
      limit, offset, keepEmptyRows: false,
    }, env, f);
    const rows = data.rows ?? [];
    for (const r of rows) {
      const [date, source, medium, campaign, landingPage] = r.dimensionValues.map((d) => d.value);
      const [sessions, users, keyEvents, purchases, revenue] = r.metricValues.map((m) => Number(m.value) || 0);
      out.push({ date: isoDate(date), source, medium, campaign, landingPage, sessions, users, keyEvents, purchases, revenue });
    }
    if (rows.length < limit || out.length >= (data.rowCount ?? 0)) break;
  }
  return out;
}

/** Cheap call that proves the service account can read the property. */
export async function checkGa4(env: NodeJS.ProcessEnv = process.env, fetchImpl: Fetch = fetch): Promise<{ ok: boolean; detail: string }> {
  try {
    const data = await runReport({ dateRanges: [{ startDate: "7daysAgo", endDate: "yesterday" }], metrics: [{ name: "sessions" }] }, env, fetchImpl);
    return { ok: true, detail: `Property ${ga4Property(env)} readable (${data.rows?.[0]?.metricValues[0].value ?? 0} sessions in the last 7 days)` };
  } catch (e) { return { ok: false, detail: e instanceof Error ? e.message : "error" }; }
}
