import { describe, it, expect } from "vitest";
import { injectHead, opportunityPage, productPage, renderHead, staticPage } from "./seo.js";

const product = { id: 7, name: 'Men\'s "Ankara" Shirt', slug: null, price: "180", image: "https://images.unsplash.com/photo-1?w=600", stock: 3, categorySlug: "fashion", vendor: "Shop </script>" };

describe("page tags", () => {
  it("keeps titles under 60 and descriptions under 155 characters", () => {
    const page = productPage({ ...product, name: "A very long product name that a seller typed in without thinking about search" });
    expect(page.title.length).toBeLessThan(60);
    expect(page.description.length).toBeLessThan(155);
  });
  it("puts the price in the link preview and escapes seller text", () => {
    const head = renderHead(productPage(product));
    expect(head).toContain('og:title" content="Men\'s &quot;Ankara&quot; Shirt – K180"');
    expect(head).toContain('canonical" href="https://shop.peza.africa/product/7"');
    expect(head).not.toContain("Shop </script>");
  });
  it("keeps demo products and private pages out of search", () => {
    expect(renderHead(productPage({ ...product, slug: "demo-x" }))).toContain("noindex");
    expect(renderHead(staticPage("cart"))).toContain("noindex");
  });
  it("tells Google the product's return policy, matching /returns", () => {
    const offer = (productPage(product).jsonLd[0] as { offers: { hasMerchantReturnPolicy: Record<string, unknown> } }).offers;
    expect(offer.hasMerchantReturnPolicy).toMatchObject({
      applicableCountry: "ZM", merchantReturnDays: 7, merchantReturnLink: "https://shop.peza.africa/returns",
      returnFees: "https://schema.org/ReturnFeesCustomerResponsibility", itemDefectReturnFees: "https://schema.org/FreeReturn",
    });
  });
  it("returns 404 for unknown pages", () => expect(staticPage("nope").status).toBe(404));
  it("replaces the homepage tags", () => {
    const html = injectHead('<head><title>Home</title><link rel="canonical" href="/" /><meta property="og:title" content="Home" /></head>', "<title>$& New</title>");
    expect(html).toBe("<head><title>$& New</title>\n</head>");
  });
});

describe("server-rendered body", () => {
  it("puts an H1, facts and crawlable links inside the React root", async () => {
    const { injectBody, productBody, renderBody } = await import("./seo.js");
    const html = injectBody('<body><div id="root"></div></body>', renderBody(productBody({ ...product, description: "Cotton <b>shirt</b>" }, [{ id: 8, name: "Kitenge Dress", price: "250" }])));
    expect(html).toContain('<div id="root"><div data-ssr="1"');
    expect(html).toContain("<h1>Men's &quot;Ankara&quot; Shirt</h1>");
    expect(html).toContain('<a href="/product/8">Kitenge Dress</a>');
    expect(html).toContain('<a href="/fashion">Fashion</a>');
    expect(html).toContain("Cotton &lt;b&gt;shirt&lt;/b&gt;");
    expect(html).not.toMatch(/review|rating/i);
  });
  it("uses approved wording without touching facts", async () => {
    const { applyOverride } = await import("./seo.js");
    const page = applyOverride(productPage(product), { title: "Ankara Shirt in Lusaka | Peza", meta_description: null, h1: null, image_alt: null });
    expect(page.title).toBe("Ankara Shirt in Lusaka | Peza");
    expect(page.description).toBe(productPage(product).description);
    expect(JSON.stringify(page.jsonLd)).toContain('"price":"180.00"');
  });
  it("writes llms.txt from site facts", async () => {
    const { llmsTxt } = await import("./seo.js");
    const t = llmsTxt([{ slug: "agro", name: "Agro & Farming" }, { slug: "cars", name: "Cars" }]);
    expect(t).toMatch(/^# Peza\n/);
    expect(t).toContain("(https://shop.peza.africa/agro)");
    expect(t).toContain("(https://shop.peza.africa/shop?cat=cars)");
    expect(t).not.toMatch(/#1|leading|best/i);
  });
});

describe("PEZA Opportunities pages", () => {
  it("serves the new pages with their own titles, not 404", () => {
    for (const p of ["opportunities", "opportunities/jobs", "opportunities/internships", "opportunities/business", "opportunities/career", "opportunities/safety"]) {
      const page = staticPage(p);
      expect(page.status, p).toBe(200);
      expect(page.noindex, p).toBeFalsy();
      expect(page.title, p).not.toContain("not found");
    }
    expect(staticPage("opportunities/jobs").title).toContain("Jobs in Zambia");
  });
  it("points the old /jobs link at the new jobs page", () => expect(renderHead(staticPage("jobs"))).toContain('href="https://shop.peza.africa/opportunities/jobs"'));
  it("keeps account pages out of search, and 404s unknown sections", () => {
    for (const p of ["opportunities/applications", "opportunities/profile", "opportunities/cv/3", "opportunities/employers", "opportunities/post-gig"]) expect(staticPage(p).noindex, p).toBe(true);
    expect(staticPage("opportunities/nonsense").status).toBe(404);
  });
  it("gives jobs a schema.org JobPosting", () => {
    const page = opportunityPage({ slug: "shop-assistant-kitwe-1", title: "Shop Assistant", department: "jobs", organisationName: "Kitwe Traders", summary: "Serve customers.", description: "Serve customers and keep stock.",
      employmentType: "full_time", workMode: "onsite", province: "Copperbelt", town: "Kitwe", nationwide: false, salaryMin: 3500, salaryMax: 4500, salaryPeriod: "month", deadline: "2026-12-31", publishedAt: new Date("2026-12-01"), website: null });
    const job = page.jsonLd?.[0] as Record<string, unknown>;
    expect(job["@type"]).toBe("JobPosting");
    expect(job.validThrough).toBe("2026-12-31T23:59:59+02:00");
    expect(job.employmentType).toBe("FULL_TIME");
    expect(page.title).toContain("Shop Assistant at Kitwe Traders");
  });
});
