import { describe, it, expect } from "vitest";
import { generateKeyPairSync, createVerify } from "node:crypto";
import { googleAccessToken, parseServiceAccount, signJwt } from "./google.js";
import { checkSearchConsole, fetchSearchAnalytics } from "./searchConsole.js";
import { parsePsi } from "./pagespeed.js";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const sa = { client_email: "seo@peza.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };

describe("service account", () => {
  it("accepts raw or base64 JSON and rejects junk", () => {
    expect(parseServiceAccount(JSON.stringify(sa))?.client_email).toBe(sa.client_email);
    expect(parseServiceAccount(Buffer.from(JSON.stringify(sa)).toString("base64"))?.client_email).toBe(sa.client_email);
    expect(parseServiceAccount("nope")).toBeNull();
    expect(parseServiceAccount(undefined)).toBeNull();
  });
  it("signs a verifiable RS256 JWT", () => {
    const jwt = signJwt(sa, ["scope-a"], 1000);
    const [h, c, s] = jwt.split(".");
    const v = createVerify("RSA-SHA256"); v.update(`${h}.${c}`);
    expect(v.verify(publicKey, Buffer.from(s, "base64url"))).toBe(true);
    expect(JSON.parse(Buffer.from(c, "base64url").toString())).toMatchObject({ iss: sa.client_email, scope: "scope-a", iat: 1000, exp: 4600 });
  });
});

describe("Search Console", () => {
  const env = { GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify(sa) };
  it("exchanges the JWT and pages through results", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (u: string | URL, init?: RequestInit) => {
      calls.push(String(u));
      if (String(u).includes("oauth2")) return new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }));
      expect((init?.headers as Record<string, string>).authorization).toBe("Bearer t");
      return new Response(JSON.stringify({ rows: [{ keys: ["2026-12-01", "phones zambia", "https://shop.peza.africa/electronics"], clicks: 2, impressions: 40, ctr: 0.05, position: 6.2 }] }));
    }) as typeof fetch;
    const rows = await fetchSearchAnalytics({ startDate: "2026-12-01", endDate: "2026-12-07", env, fetchImpl });
    expect(rows).toEqual([{ date: "2026-12-01", query: "phones zambia", page: "https://shop.peza.africa/electronics", clicks: 2, impressions: 40, ctr: 0.05, position: 6.2 }]);
    expect(calls[1]).toContain(encodeURIComponent("sc-domain:peza.africa"));
    await expect(googleAccessToken(["x"], {}, fetchImpl)).rejects.toThrow(/GOOGLE_SERVICE_ACCOUNT_JSON/);
  });
  it("reports missing access plainly", async () => {
    const fetchImpl = (async (u: string | URL) => String(u).includes("oauth2") ? new Response(JSON.stringify({ access_token: "t2", expires_in: 3600 })) : new Response("", { status: 403 })) as typeof fetch;
    expect(await checkSearchConsole({ ...env, GSC_SITE_URL: "https://shop.peza.africa/" }, fetchImpl)).toEqual({ ok: false, detail: "Service account has no access to this property" });
  });
});

describe("PageSpeed", () => {
  it("parses lab and field data", () => {
    const r = parsePsi("https://shop.peza.africa/", "mobile", { lighthouseResult: { categories: { performance: { score: 0.42 }, seo: { score: 0.9 } }, audits: { "largest-contentful-paint": { numericValue: 4123.4 }, "cumulative-layout-shift": { numericValue: 0.01 } } }, loadingExperience: {} });
    expect(r).toMatchObject({ performance: 42, seo: 90, accessibility: null, lcpMs: 4123, cls: 0.01, fieldData: null });
  });
});
