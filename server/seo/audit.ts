// Technical SEO engine: crawls robots.txt, the sitemap and every sitemap page
// the way a crawler without JavaScript sees them, then reports prioritised issues.

export type Severity = "critical" | "high" | "medium" | "low";
export interface Issue { url: string; code: string; severity: Severity; message: string; detail?: Record<string, unknown> }
export interface PageFacts { url: string; status: number; redirects: string[]; title: string | null; description: string | null; canonical: string | null; noindex: boolean; h1: string[]; internalLinks: string[]; imagesWithoutAlt: number; jsonLdTypes: string[]; jsonLdErrors: number; ogImage: string | null; bytes: number; ms: number }

export const SEVERITY_WEIGHT: Record<Severity, number> = { critical: 15, high: 6, medium: 2, low: 0.5 };

const attr = (tag: string, name: string) => new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag)?.slice(2).find((v) => v !== undefined) ?? null;
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const stripTags = (s: string) => decode(s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());

function metaContent(html: string, key: "name" | "property", value: string): string | null {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    if ((attr(m[0], key) ?? "").toLowerCase() === value) { const c = attr(m[0], "content"); return c === null ? null : decode(c); }
  }
  return null;
}

/** Reads what a non-JavaScript crawler gets from one HTML response. */
export function extractFacts(url: string, status: number, html: string, redirects: string[] = [], ms = 0): PageFacts {
  const origin = new URL(url).origin;
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const canonicalTag = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).find((t) => (attr(t, "rel") ?? "").toLowerCase() === "canonical");
  const robots = (metaContent(html, "name", "robots") ?? "").toLowerCase();
  const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? "";
  const links = new Set<string>();
  for (const m of body.matchAll(/<a\b[^>]*>/gi)) {
    const href = attr(m[0], "href");
    if (!href || href.startsWith("#") || /^(mailto|tel|javascript):/i.test(href)) continue;
    try { const u = new URL(decode(href), url); if (u.origin === origin) links.add(u.origin + u.pathname + u.search); } catch { /* bad href */ }
  }
  let jsonLdErrors = 0;
  const jsonLdTypes: string[] = [];
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1]);
      const nodes = Array.isArray(data) ? data : data["@graph"] ?? [data];
      for (const n of nodes) if (n?.["@type"]) jsonLdTypes.push(...[].concat(n["@type"]));
    } catch { jsonLdErrors++; }
  }
  return {
    url, status, redirects, ms, bytes: html.length,
    title: title === undefined ? null : stripTags(title),
    description: metaContent(html, "name", "description"),
    canonical: canonicalTag ? attr(canonicalTag, "href") : null,
    noindex: /noindex/.test(robots),
    h1: [...body.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => stripTags(m[1])).filter(Boolean),
    internalLinks: [...links],
    imagesWithoutAlt: [...body.matchAll(/<img\b[^>]*>/gi)].filter((m) => !(attr(m[0], "alt") ?? "").trim() && !/aria-hidden\s*=\s*["']true/i.test(m[0])).length,
    jsonLdTypes, jsonLdErrors,
    ogImage: metaContent(html, "property", "og:image"),
  };
}

/** Issues for one page that is listed in the sitemap (so it should be indexable). */
export function checkPage(p: PageFacts): Issue[] {
  const out: Issue[] = [];
  const add = (code: string, severity: Severity, message: string, detail?: Record<string, unknown>) => out.push({ url: p.url, code, severity, message, detail });
  if (p.status >= 500) { add("server_error", "critical", `Server error ${p.status}`); return out; }
  if (p.status === 404 || p.status === 410) { add("sitemap_dead_url", "critical", `Listed in the sitemap but returns ${p.status}`); return out; }
  if (p.status !== 200) add("bad_status", "high", `Returns HTTP ${p.status}`);
  if (p.redirects.length > 1) add("redirect_chain", "medium", `Redirect chain of ${p.redirects.length} hops`, { chain: p.redirects });
  else if (p.redirects.length === 1) add("sitemap_redirect", "low", "Sitemap URL redirects; list the final URL instead", { to: p.redirects[0] });
  if (p.noindex) add("sitemap_noindex", "high", "Listed in the sitemap but marked noindex");
  if (!p.title) add("missing_title", "high", "No <title>");
  else if (p.title.length > 60) add("long_title", "low", `Title is ${p.title.length} characters (over 60 may be cut)`);
  else if (p.title.length < 15) add("short_title", "medium", `Title is only ${p.title.length} characters`);
  if (!p.description) add("missing_description", "medium", "No meta description");
  else if (p.description.length > 160) add("long_description", "low", `Description is ${p.description.length} characters`);
  if (!p.noindex) {
    if (!p.canonical) add("missing_canonical", "medium", "No canonical link");
    else {
      const norm = (u: string) => { try { const x = new URL(u, p.url); return x.origin + x.pathname.replace(/\/$/, ""); } catch { return u; } };
      if (norm(p.canonical) !== norm(p.url)) add("canonical_mismatch", "medium", "Canonical points to a different URL", { canonical: p.canonical });
    }
  }
  if (p.h1.length === 0) add("no_server_h1", "medium", "No <h1> in the HTML (content only appears after JavaScript runs)");
  else if (p.h1.length > 1) add("multiple_h1", "low", `${p.h1.length} <h1> tags`);
  if (p.internalLinks.length === 0) add("no_server_links", "high", "No crawlable internal links in the HTML");
  if (p.imagesWithoutAlt > 0) add("img_missing_alt", "low", `${p.imagesWithoutAlt} image(s) without alt text`);
  if (p.jsonLdErrors > 0) add("jsonld_invalid", "high", `${p.jsonLdErrors} structured-data block(s) are not valid JSON`);
  if (/\/product\/\d+$/.test(new URL(p.url).pathname) && !p.jsonLdTypes.includes("Product")) add("product_schema_missing", "high", "Product page without Product structured data");
  if (!p.ogImage) add("missing_og_image", "low", "No og:image for link previews");
  if (p.ms > 2500) add("slow_ttfb", "medium", `HTML took ${Math.round(p.ms)} ms`);
  return out;
}

/** Duplicate titles/descriptions across pages. */
export function checkDuplicates(pages: PageFacts[]): Issue[] {
  const out: Issue[] = [];
  for (const field of ["title", "description"] as const) {
    const seen = new Map<string, string[]>();
    for (const p of pages) if (p[field] && !p.noindex && p.status === 200) seen.set(p[field]!, [...(seen.get(p[field]!) ?? []), p.url]);
    for (const [value, urls] of seen) if (urls.length > 1) for (const url of urls) out.push({ url, code: `duplicate_${field}`, severity: "medium", message: `Same ${field} as ${urls.length - 1} other page(s)`, detail: { value, urls } });
  }
  return out;
}

export function checkRobots(text: string | null, status: number): Issue[] {
  const out: Issue[] = [];
  if (status !== 200 || text === null) return [{ url: "/robots.txt", code: "robots_missing", severity: "high", message: `robots.txt returns ${status}` }];
  if (!/^sitemap:/im.test(text)) out.push({ url: "/robots.txt", code: "robots_no_sitemap", severity: "low", message: "robots.txt does not point to the sitemap" });
  // A bare "Disallow: /" under "User-agent: *" blocks the whole site.
  const groups = text.split(/(?=^user-agent:)/im);
  for (const g of groups) if (/^user-agent:\s*\*\s*$/im.test(g) && /^disallow:\s*\/\s*$/im.test(g)) out.push({ url: "/robots.txt", code: "robots_blocks_all", severity: "critical", message: "robots.txt blocks every crawler from the whole site" });
  return out;
}

export function parseSitemap(xml: string): { urls: string[]; hasLastmod: boolean; images: number } {
  return {
    urls: [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => decode(m[1])).filter((u) => !/\.(jpe?g|png|webp|gif)(\?|$)/i.test(u)),
    hasLastmod: /<lastmod>/.test(xml),
    images: (xml.match(/<image:image>/g) ?? []).length,
  };
}

/** 0-100. Weighted by severity, averaged over pages so big sites aren't punished for size. */
export function healthScore(issues: Issue[], pages: number): number {
  if (pages <= 0) return 0;
  const penalty = issues.reduce((s, i) => s + SEVERITY_WEIGHT[i.severity], 0);
  return Math.max(0, Math.min(100, Math.round(100 - (penalty / pages) * 4)));
}

type Fetch = typeof fetch;
const UA = "Mozilla/5.0 (compatible; PezaSEOAudit/1.0; +https://shop.peza.africa)";

async function fetchFollow(url: string, fetchImpl: Fetch, timeoutMs: number): Promise<{ status: number; text: string; redirects: string[]; ms: number; finalUrl: string }> {
  const redirects: string[] = [];
  let current = url;
  const t0 = Date.now();
  for (let hop = 0; hop < 6; hop++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(current, { redirect: "manual", signal: ctl.signal, headers: { "user-agent": UA } });
      const loc = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && loc) { current = new URL(loc, current).toString(); redirects.push(`${res.status} ${current}`); continue; }
      return { status: res.status, text: await res.text(), redirects, ms: Date.now() - t0, finalUrl: current };
    } finally { clearTimeout(timer); }
  }
  return { status: 310, text: "", redirects, ms: Date.now() - t0, finalUrl: current };
}

async function pool<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

export interface AuditResult { pagesChecked: number; score: number; issues: Issue[]; sitemapUrls: number; truncated: boolean; summary: Record<string, unknown> }

export async function runTechnicalAudit(opts: { base: string; fetchImpl?: Fetch; maxPages?: number; concurrency?: number; timeoutMs?: number; deadline?: number }): Promise<AuditResult> {
  const f = opts.fetchImpl ?? fetch;
  const timeout = opts.timeoutMs ?? 8000;
  const deadline = opts.deadline ?? Date.now() + 20_000;
  const issues: Issue[] = [];
  const robots = await fetchFollow(`${opts.base}/robots.txt`, f, timeout).catch(() => ({ status: 0, text: "", redirects: [], ms: 0, finalUrl: "" }));
  issues.push(...checkRobots(robots.status === 200 ? robots.text : null, robots.status));
  const sm = await fetchFollow(`${opts.base}/sitemap.xml`, f, timeout).catch(() => ({ status: 0, text: "", redirects: [], ms: 0, finalUrl: "" }));
  if (sm.status !== 200) issues.push({ url: "/sitemap.xml", code: "sitemap_unavailable", severity: "critical", message: `sitemap.xml returns ${sm.status}` });
  const sitemap = parseSitemap(sm.status === 200 ? sm.text : "");
  if (sm.status === 200 && !sitemap.hasLastmod) issues.push({ url: "/sitemap.xml", code: "sitemap_no_lastmod", severity: "low", message: "Sitemap has no <lastmod> dates" });
  const toCheck = sitemap.urls.slice(0, opts.maxPages ?? 80);
  const pages: PageFacts[] = [];
  await pool(toCheck, opts.concurrency ?? 6, async (url) => {
    if (Date.now() > deadline) return;
    try {
      const r = await fetchFollow(url, f, timeout);
      const facts = extractFacts(url, r.status, r.text, r.redirects, r.ms);
      pages.push(facts);
      issues.push(...checkPage(facts));
    } catch (e) {
      issues.push({ url, code: "fetch_failed", severity: "high", message: `Could not fetch: ${e instanceof Error ? e.name : "error"}` });
    }
  });
  issues.push(...checkDuplicates(pages));
  // Broken internal links: links found in pages that are not sitemap URLs.
  const known = new Set(sitemap.urls.map((u) => u.replace(/\/$/, "")));
  const extra = [...new Set(pages.flatMap((p) => p.internalLinks))].filter((u) => !known.has(u.replace(/\/$/, ""))).slice(0, 25);
  await pool(extra, opts.concurrency ?? 6, async (url) => {
    if (Date.now() > deadline) return;
    try {
      const r = await fetchFollow(url, f, timeout);
      if (r.status >= 400) issues.push({ url, code: "broken_internal_link", severity: "high", message: `Internal link returns ${r.status}`, detail: { linkedFrom: pages.filter((p) => p.internalLinks.includes(url)).map((p) => p.url).slice(0, 5) } });
    } catch { /* timeouts are reported for sitemap pages only */ }
  });
  const truncated = pages.length < toCheck.length || sitemap.urls.length > toCheck.length;
  const bySeverity = Object.fromEntries((["critical", "high", "medium", "low"] as Severity[]).map((s) => [s, issues.filter((i) => i.severity === s).length]));
  return {
    pagesChecked: pages.length, score: healthScore(issues, Math.max(1, pages.length)), issues, sitemapUrls: sitemap.urls.length, truncated,
    summary: { bySeverity, sitemapUrls: sitemap.urls.length, sitemapImages: sitemap.images, avgMs: pages.length ? Math.round(pages.reduce((s, p) => s + p.ms, 0) / pages.length) : null, robotsStatus: robots.status },
  };
}
