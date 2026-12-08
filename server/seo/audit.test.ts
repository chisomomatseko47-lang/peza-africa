import { describe, it, expect } from "vitest";
import { checkDuplicates, checkPage, checkRobots, extractFacts, healthScore, parseSitemap, runTechnicalAudit } from "./audit.js";

const shell = (head: string, body = '<div id="root"></div>') => `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;

describe("extractFacts", () => {
  it("reads what a crawler without JavaScript sees", () => {
    const f = extractFacts("https://shop.peza.africa/product/1", 200, shell(
      `<title>Phone Price in Zambia: K900 | Peza</title><meta name="description" content="Buy it" /><link rel="canonical" href="https://shop.peza.africa/product/1" /><meta property="og:image" content="x.jpg" /><script type="application/ld+json">{"@type":"Product"}</script>`,
      `<div id="root"><h1>Phone</h1><img src="a.jpg"><a href="/electronics">Electronics</a><a href="https://wa.me/1">wa</a><a href="#top">top</a></div>`));
    expect(f).toMatchObject({ title: "Phone Price in Zambia: K900 | Peza", description: "Buy it", h1: ["Phone"], imagesWithoutAlt: 1, jsonLdTypes: ["Product"], noindex: false });
    expect(f.internalLinks).toEqual(["https://shop.peza.africa/electronics"]);
  });
});

describe("checkPage", () => {
  it("flags an empty client-rendered page", () => {
    const codes = checkPage(extractFacts("https://shop.peza.africa/", 200, shell(`<title>Online Shopping in Zambia | Peza</title><meta name="description" content="d" /><link rel="canonical" href="https://shop.peza.africa/" /><meta property="og:image" content="x" />`))).map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["no_server_h1", "no_server_links"]));
  });
  it("flags dead and noindexed sitemap URLs", () => {
    expect(checkPage(extractFacts("https://shop.peza.africa/x", 404, "")).map((i) => i.code)).toEqual(["sitemap_dead_url"]);
    const p = extractFacts("https://shop.peza.africa/cart", 200, shell(`<title>Peza Shop cart page</title><meta name="robots" content="noindex" />`));
    expect(checkPage(p).map((i) => i.code)).toContain("sitemap_noindex");
  });
  it("flags product pages without Product schema and redirect chains", () => {
    const p = extractFacts("https://shop.peza.africa/product/9", 200, shell("<title>Something long enough here</title>"), ["301 a", "301 b"]);
    expect(checkPage(p).map((i) => i.code)).toEqual(expect.arrayContaining(["product_schema_missing", "redirect_chain", "missing_canonical"]));
  });
});

describe("site-level checks", () => {
  it("finds duplicate titles", () => {
    const a = extractFacts("https://s/a", 200, shell("<title>Same title for both</title>"));
    const b = extractFacts("https://s/b", 200, shell("<title>Same title for both</title>"));
    expect(checkDuplicates([a, b]).filter((i) => i.code === "duplicate_title")).toHaveLength(2);
  });
  it("catches a robots.txt that blocks everything", () => {
    expect(checkRobots("User-agent: *\nDisallow: /", 200).map((i) => i.code)).toEqual(["robots_no_sitemap", "robots_blocks_all"]);
    expect(checkRobots("User-agent: *\nAllow: /\nSitemap: https://x/sitemap.xml", 200)).toEqual([]);
  });
  it("parses sitemaps", () => expect(parseSitemap("<urlset><url><loc>https://a/</loc><lastmod>2026</lastmod><image:image><image:loc>https://i/x.jpg</image:loc></image:image></url></urlset>")).toEqual({ urls: ["https://a/"], hasLastmod: true, images: 1 }));
  it("scores 100 with no issues and lower with severe ones", () => {
    expect(healthScore([], 10)).toBe(100);
    expect(healthScore([{ url: "", code: "x", severity: "critical", message: "" }], 1)).toBeLessThan(50);
  });
});

describe("runTechnicalAudit", () => {
  it("crawls robots, sitemap and pages through fetch", async () => {
    const html = shell(`<title>Online Shopping in Zambia | Peza</title><meta name="description" content="d" /><link rel="canonical" href="https://shop.peza.africa/" /><meta property="og:image" content="x" />`, `<div id="root"><h1>Shop</h1><a href="/gone">gone</a></div>`);
    const fetchImpl = (async (u: string | URL) => {
      const url = String(u);
      if (url.endsWith("/robots.txt")) return new Response("User-agent: *\nAllow: /\nSitemap: https://shop.peza.africa/sitemap.xml");
      if (url.endsWith("/sitemap.xml")) return new Response("<urlset><url><loc>https://shop.peza.africa/</loc></url></urlset>");
      if (url.endsWith("/gone")) return new Response("nope", { status: 404 });
      return new Response(html);
    }) as typeof fetch;
    const r = await runTechnicalAudit({ base: "https://shop.peza.africa", fetchImpl });
    expect(r.pagesChecked).toBe(1);
    expect(r.issues.map((i) => i.code)).toEqual(expect.arrayContaining(["broken_internal_link", "sitemap_no_lastmod"]));
  });
});
