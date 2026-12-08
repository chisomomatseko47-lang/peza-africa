import { describe, it, expect } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { fetchSitemaps, inspectUrl } from "./searchConsole.js";
import { checkGa4, fetchGa4Acquisition, ga4Property } from "./analytics.js";
import { fetchInstagramInsights, fetchMetaCatalog, fetchPageInsights, metaConfig, metaMissing } from "./meta.js";
import { fetchTikTokAccount, tiktokGet, tiktokConfig, tiktokMissing } from "./tiktok.js";
import { catalogStatus, gscIndexStatus, pullGa4, socialInsights } from "./connectorJobs.js";
import { integrationStatus } from "../routers/seo.js";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const sa = { client_email: "conn@peza.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };
const googleEnv = { GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa), GA4_PROPERTY_ID: "properties/123" };

type Handler = (url: string, init?: RequestInit) => unknown;
const fakeFetch = (handler: Handler, calls: { url: string; init?: RequestInit }[] = []) => (async (u: string | URL, init?: RequestInit) => {
  const url = String(u);
  calls.push({ url, init });
  if (url.includes("oauth2.googleapis.com")) return new Response(JSON.stringify({ access_token: "g-token", expires_in: 3600 }));
  const out = handler(url, init);
  return out instanceof Response ? out : new Response(JSON.stringify(out));
}) as typeof fetch;

describe("Search Console sitemaps and URL inspection", () => {
  it("sums submitted URLs and keeps 'indexed' null when Google doesn't report it", async () => {
    const f = fakeFetch(() => ({ sitemap: [
      { path: "https://shop.peza.africa/sitemap.xml", lastDownloaded: "2026-12-06T10:00:00Z", warnings: "1", errors: "0", contents: [{ type: "web", submitted: "151" }, { type: "image", submitted: "40" }] },
      { path: "https://shop.peza.africa/old.xml", isPending: true, contents: [{ submitted: "5", indexed: "3" }] },
    ] }));
    const [a, b] = await fetchSitemaps(googleEnv, f);
    expect(a).toMatchObject({ submitted: 191, indexed: null, warnings: 1, errors: 0, isPending: false });
    expect(b).toMatchObject({ submitted: 5, indexed: 3, isPending: true });
  });
  it("reads the index status of one URL", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const f = fakeFetch(() => ({ inspectionResult: { indexStatusResult: { verdict: "PASS", coverageState: "Submitted and indexed", googleCanonical: "https://shop.peza.africa/product/12" } } }), calls);
    const r = await inspectUrl("https://shop.peza.africa/product/12", googleEnv, f);
    expect(r).toMatchObject({ verdict: "PASS", coverageState: "Submitted and indexed", lastCrawlTime: null });
    expect(JSON.parse(String(calls.at(-1)?.init?.body))).toMatchObject({ inspectionUrl: "https://shop.peza.africa/product/12", siteUrl: "sc-domain:peza.africa" });
  });
});

describe("GA4 acquisition", () => {
  it("accepts 'properties/123' or '123', pages, and converts dates", async () => {
    expect(ga4Property({ GA4_PROPERTY_ID: "properties/123" })).toBe("123");
    const bodies: Record<string, unknown>[] = [];
    const row = (d: string) => ({ dimensionValues: [d, "google", "organic", "(not set)", "/electronics"].map((value) => ({ value })), metricValues: ["10", "8", "2", "1", "450.5"].map((value) => ({ value })) });
    const f = fakeFetch((url, init) => {
      expect(url).toContain("/properties/123:runReport");
      const body = JSON.parse(String(init?.body)); bodies.push(body);
      return body.offset === 0 ? { rows: Array.from({ length: 10_000 }, () => row("20261201")), rowCount: 10_001 } : { rows: [row("20261202")], rowCount: 10_001 };
    });
    const rows = await fetchGa4Acquisition({ startDate: "2026-12-01", endDate: "2026-12-02", env: googleEnv, fetchImpl: f });
    expect(rows).toHaveLength(10_001);
    expect(rows.at(-1)).toEqual({ date: "2026-12-02", source: "google", medium: "organic", campaign: "(not set)", landingPage: "/electronics", sessions: 10, users: 8, keyEvents: 2, purchases: 1, revenue: 450.5 });
    expect(bodies.map((b) => b.offset)).toEqual([0, 10_000]);
  });
  it("passes Google's reason through when access is denied", async () => {
    const f = fakeFetch(() => new Response(JSON.stringify({ error: { message: "User does not have sufficient permissions for this property." } }), { status: 403 }));
    expect(await checkGa4(googleEnv, f)).toEqual({ ok: false, detail: "GA4 report failed (403): User does not have sufficient permissions for this property." });
  });
});

describe("Meta connector", () => {
  const env = { META_ACCESS_TOKEN: "m-token", META_PAGE_ID: "111", META_IG_USER_ID: "222", META_CATALOG_ID: "333", META_PAGE_METRICS: "page_post_engagements,page_retired_metric" };
  it("never borrows the WhatsApp credentials and names exactly what is missing", () => {
    const waOnly = { META_WA_TOKEN: "x", META_WA_APP_SECRET: "y", META_WA_PHONE_NUMBER_ID: "z" };
    expect(metaConfig(waOnly).token).toBeNull();
    expect(metaMissing(waOnly)).toEqual({ page: ["META_ACCESS_TOKEN", "META_PAGE_ID"], instagram: ["META_ACCESS_TOKEN", "META_IG_USER_ID"], catalog: ["META_ACCESS_TOKEN", "META_CATALOG_ID"] });
    expect(metaMissing(env)).toEqual({ page: [], instagram: [], catalog: [] });
  });
  it("fetches each metric on its own, sends the token in a header, and reports rejected metrics", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const f = fakeFetch((url) => {
      if (url.includes("page_retired_metric")) return new Response(JSON.stringify({ error: { message: "(#100) The value must be a valid insights metric", code: 100 } }), { status: 400 });
      if (url.includes("/insights")) return { data: [{ name: "page_post_engagements", values: [{ value: 12, end_time: "2026-12-06T08:00:00+0000" }, { value: { a: 1 }, end_time: "2026-12-07T08:00:00+0000" }] }] };
      return { name: "Peza", followers_count: 1200 };
    }, calls);
    const r = await fetchPageInsights("2026-12-05", "2026-12-06", env, f);
    expect(r.profile).toEqual({ name: "Peza", followers_count: 1200 });
    expect(r.values).toEqual([{ metric: "page_post_engagements", date: "2026-12-05", value: 12 }]); // breakdown objects are skipped, not summed
    expect(r.errors).toEqual([{ metric: "page_retired_metric", error: "Meta API: (#100) The value must be a valid insights metric" }]);
    for (const c of calls) {
      expect(c.url).not.toContain("m-token");
      expect((c.init?.headers as Record<string, string>).authorization).toBe("Bearer m-token");
      expect(c.init?.method ?? "GET").toBe("GET");
    }
  });
  it("reads Instagram totals for one day and catalogue counts", async () => {
    const f = fakeFetch((url) => {
      if (url.includes("/222/insights")) return { data: [{ name: url.match(/metric=([a-z_]+)/)![1], total_value: { value: 7 } }] };
      if (url.includes("/222")) return { username: "peza.africa", followers_count: 300, media_count: 12 };
      if (url.includes("/333/product_feeds")) return { data: [{ id: "f1", name: "Main feed", latest_upload: { end_time: "2026-12-06", error_count: 2, warning_count: 0 } }] };
      return { id: "333", name: "Peza catalogue", product_count: 0, vertical: "commerce" };
    });
    const ig = await fetchInstagramInsights("2026-12-06", { ...env, META_IG_METRICS: "reach,profile_views" }, f);
    expect(ig.values).toEqual([{ metric: "reach", date: "2026-12-06", value: 7 }, { metric: "profile_views", date: "2026-12-06", value: 7 }]);
    expect(ig.profile).toEqual({ username: "peza.africa", followers_count: 300, media_count: 12 });
    const cat = await fetchMetaCatalog(env, f);
    expect(cat).toMatchObject({ name: "Peza catalogue", productCount: 0 });
    expect(cat.detail.feeds).toEqual([{ id: "f1", name: "Main feed", lastUpload: "2026-12-06", errors: 2, warnings: 0 }]);
  });
});

describe("TikTok connector", () => {
  const env = { TIKTOK_ACCESS_TOKEN: "t-token", TIKTOK_BUSINESS_ID: "biz1", TIKTOK_ACCOUNT_FIELDS: "followers_count,video_views" };
  it("names missing settings", () => {
    expect(tiktokMissing({})).toEqual({ account: ["TIKTOK_ACCESS_TOKEN", "TIKTOK_BUSINESS_ID"], catalog: ["TIKTOK_ACCESS_TOKEN", "TIKTOK_BC_ID", "TIKTOK_CATALOG_ID"] });
  });
  it("treats a non-zero code as an error even with HTTP 200", async () => {
    const f = fakeFetch(() => ({ code: 40001, message: "Access token is invalid" }));
    await expect(tiktokGet(tiktokConfig(env), "business/get/", {}, f)).rejects.toThrow("TikTok API: Access token is invalid");
  });
  it("keeps only numeric daily values", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const f = fakeFetch(() => ({ code: 0, data: { username: "peza", followers_count: 50, metrics: [{ date: "2026-12-05", video_views: 120, followers_count: null }, { date: "2026-12-06", video_views: 80, followers_count: 50 }] } }), calls);
    const r = await fetchTikTokAccount("2026-12-05", "2026-12-06", env, f);
    expect(r.values).toEqual([{ metric: "video_views", date: "2026-12-05", value: 120 }, { metric: "followers_count", date: "2026-12-06", value: 50 }, { metric: "video_views", date: "2026-12-06", value: 80 }]);
    expect((calls[0].init?.headers as Record<string, string>)["Access-Token"]).toBe("t-token");
    expect(calls[0].url).not.toContain("t-token");
  });
});

describe("jobs without credentials", () => {
  const noDb = { execute: async () => { throw new Error("must not touch the database"); } };
  it("skip with the exact missing settings and never call the database", async () => {
    expect(await gscIndexStatus(noDb, {})).toEqual({ status: "skipped", summary: { reason: "Search Console is not connected", missing: ["GOOGLE_SERVICE_ACCOUNT_JSON"] } });
    expect(await pullGa4(noDb, {})).toEqual({ status: "skipped", summary: { reason: "GA4 reporting is not connected", missing: ["GOOGLE_SERVICE_ACCOUNT_JSON", "GA4_PROPERTY_ID"] } });
    expect((await socialInsights(noDb, {})).summary.missing).toEqual(["META_ACCESS_TOKEN", "META_PAGE_ID", "META_IG_USER_ID", "TIKTOK_ACCESS_TOKEN", "TIKTOK_BUSINESS_ID"]);
    expect((await catalogStatus(noDb, {})).status).toBe("skipped");
  });
  it("show every social integration as not connected with its env vars", () => {
    const list = integrationStatus({});
    for (const key of ["facebook_page", "instagram", "meta_catalog", "tiktok_account", "tiktok_catalog"]) {
      const i = list.find((x) => x.key === key)!;
      expect(i.status, key).toBe("not_connected");
      expect(i.needs[0], key).toMatch(/^Set [A-Z_]+/);
    }
    expect(list.find((x) => x.key === "pixels")?.status).toBe("not_built");
    const connected = integrationStatus({ META_ACCESS_TOKEN: "x", META_PAGE_ID: "1" }, { social_insights: "2026-12-07 06:15" });
    expect(connected.find((x) => x.key === "facebook_page")?.status).toBe("connected");
    expect(connected.find((x) => x.key === "instagram")?.status).toBe("not_connected");
  });
});
