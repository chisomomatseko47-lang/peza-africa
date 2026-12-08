// Keyword intelligence. Metrics come only from real sources (Search Console now,
// Keyword Planner later). Everything else is stored as a labelled hypothesis.

export type Intent = "transactional" | "commercial" | "informational" | "navigational" | "local" | "unknown";
export interface KeywordSeed { keyword: string; intent: Intent; clusterName: string; clusterType: string; targetUrl: string | null; source: string; confidence: "verified" | "estimated" | "hypothesis"; notes?: string }

const ZAMBIA_PLACES = /\b(lusaka|kitwe|ndola|livingstone|kabwe|chingola|mufulira|chipata|kasama|solwezi|mansa|mongu|choma|near me)\b/i;

export function classifyIntent(keyword: string): Intent {
  const k = keyword.toLowerCase();
  if (/\bpeza\b/.test(k)) return "navigational";
  if (ZAMBIA_PLACES.test(k)) return "local";
  if (/\b(price|prices|buy|order|cheap|deal|deals|delivery|shop|for sale|cost|cash on delivery)\b/.test(k)) return "transactional";
  if (/\b(best|top|vs|review|reviews|compare|comparison|which)\b/.test(k)) return "commercial";
  if (/\b(how|what|why|when|guide|tips|ideas|meaning|can i|is it)\b/.test(k)) return "informational";
  return "unknown";
}

export function conversionRelevance(intent: Intent): "high" | "medium" | "low" | "unknown" {
  return intent === "transactional" || intent === "local" ? "high" : intent === "commercial" || intent === "navigational" ? "medium" : intent === "informational" ? "low" : "unknown";
}

/** Typical organic CTR by position (rough public curve). Used only to rank opportunities, never shown as data. */
export function expectedCtr(position: number): number {
  const curve = [0, 0.28, 0.15, 0.1, 0.07, 0.05, 0.04, 0.03, 0.025, 0.02, 0.018];
  return position <= 10 ? curve[Math.max(1, Math.round(position))] : Math.max(0.002, 0.018 - (position - 10) * 0.0015);
}

/**
 * Score from real Search Console data only (null without it): extra clicks we
 * could win by moving up, weighted by how likely the search is to buy.
 */
export function opportunityScore(k: { impressions: number | null; clicks: number | null; position: number | null; intent: Intent }): number | null {
  if (!k.impressions || k.position == null) return null;
  const target = k.position > 3 ? Math.max(1, k.position - 5) : 1;
  const gain = Math.max(0, k.impressions * expectedCtr(target) - (k.clicks ?? 0));
  const weight = { high: 1.5, medium: 1, low: 0.6, unknown: 0.8 }[conversionRelevance(k.intent)];
  const striking = k.position >= 4 && k.position <= 20 ? 1.3 : 1;
  return Math.round(gain * weight * striking * 10) / 10;
}

const clip = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase().slice(0, 120);

/** Starting hypotheses from the real catalogue: brand, category and product searches. */
export function seedKeywords(categories: { slug: string; name: string; path: string }[], products: { id: number; name: string; categorySlug: string | null }[]): KeywordSeed[] {
  const out: KeywordSeed[] = [];
  const add = (keyword: string, clusterName: string, clusterType: string, targetUrl: string | null, notes?: string) =>
    out.push({ keyword: clip(keyword), intent: classifyIntent(keyword), clusterName, clusterType, targetUrl, source: "catalog", confidence: "hypothesis", notes });
  for (const b of ["peza", "peza africa", "peza zambia", "peza shop", "peza online shopping"]) add(b, "Brand", "brand", "/");
  add("online shopping in zambia", "Online shopping Zambia", "category", "/");
  add("cash on delivery zambia", "Online shopping Zambia", "category", "/");
  for (const c of categories) {
    const n = c.name.toLowerCase().replace(/&/g, "and");
    add(`${n} prices in zambia`, `${c.name}`, "category", c.path);
    add(`buy ${n} online zambia`, `${c.name}`, "category", c.path);
    add(`${n} lusaka`, `${c.name} – local`, "local", c.path, "City intent: needs a real local page before targeting");
  }
  for (const p of products) {
    const n = p.name.replace(/\(.*?\)/g, "").trim();
    add(`${n} price in zambia`, categories.find((c) => c.slug === p.categorySlug)?.name ?? "Products", "product", `/product/${p.id}`);
  }
  const seen = new Set<string>();
  return out.filter((k) => k.keyword.length > 2 && !seen.has(k.keyword) && seen.add(k.keyword));
}

/** Rolls Search Console rows up to one row per query (last N days). */
export function aggregateQueries(rows: { query: string; page: string; clicks: number; impressions: number; position: number }[]) {
  const m = new Map<string, { query: string; clicks: number; impressions: number; posWeighted: number; pages: Map<string, number> }>();
  for (const r of rows) {
    const a = m.get(r.query) ?? { query: r.query, clicks: 0, impressions: 0, posWeighted: 0, pages: new Map() };
    a.clicks += r.clicks; a.impressions += r.impressions; a.posWeighted += r.position * r.impressions;
    a.pages.set(r.page, (a.pages.get(r.page) ?? 0) + r.impressions);
    m.set(r.query, a);
  }
  return [...m.values()].map((a) => ({
    query: a.query, clicks: a.clicks, impressions: a.impressions,
    position: a.impressions ? Math.round((a.posWeighted / a.impressions) * 10) / 10 : null,
    topPage: [...a.pages.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null,
  }));
}
