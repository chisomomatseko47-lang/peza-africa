// PageSpeed Insights (Lighthouse lab data + CrUX field data when Google has enough visits).

type Fetch = typeof fetch;
export interface CwvResult { url: string; strategy: "mobile" | "desktop"; performance: number | null; seo: number | null; accessibility: number | null; lcpMs: number | null; cls: number | null; tbtMs: number | null; fieldData: Record<string, unknown> | null }

export function parsePsi(url: string, strategy: "mobile" | "desktop", j: any): CwvResult {
  const l = j?.lighthouseResult;
  const score = (k: string) => (l?.categories?.[k]?.score == null ? null : Math.round(l.categories[k].score * 100));
  const num = (k: string) => (typeof l?.audits?.[k]?.numericValue === "number" ? l.audits[k].numericValue : null);
  const le = j?.loadingExperience;
  return {
    url, strategy, performance: score("performance"), seo: score("seo"), accessibility: score("accessibility"),
    lcpMs: num("largest-contentful-paint") === null ? null : Math.round(num("largest-contentful-paint")),
    cls: num("cumulative-layout-shift"), tbtMs: num("total-blocking-time") === null ? null : Math.round(num("total-blocking-time")),
    fieldData: le?.metrics ? { overall: le.overall_category, metrics: Object.fromEntries(Object.entries(le.metrics).map(([k, v]: [string, any]) => [k, { p75: v.percentile, category: v.category }])) } : null,
  };
}

export async function runPageSpeed(url: string, strategy: "mobile" | "desktop", env: NodeJS.ProcessEnv = process.env, fetchImpl: Fetch = fetch): Promise<CwvResult> {
  const key = env.PAGESPEED_API_KEY?.trim();
  if (!key) throw new Error("PAGESPEED_API_KEY is not set");
  const q = new URLSearchParams({ url, strategy, key });
  for (const c of ["performance", "seo", "accessibility"]) q.append("category", c);
  const res = await fetchImpl(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${q}`);
  if (!res.ok) throw new Error(`PageSpeed failed (${res.status})`);
  return parsePsi(url, strategy, await res.json());
}
