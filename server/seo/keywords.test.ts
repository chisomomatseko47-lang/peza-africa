import { describe, it, expect } from "vitest";
import { aggregateQueries, classifyIntent, opportunityScore, seedKeywords } from "./keywords.js";

describe("keywords", () => {
  it("classifies intent", () => {
    expect(classifyIntent("samsung a15 price in zambia")).toBe("transactional");
    expect(classifyIntent("peza shop")).toBe("navigational");
    expect(classifyIntent("phones lusaka")).toBe("local");
    expect(classifyIntent("how to start selling online")).toBe("informational");
    expect(classifyIntent("best phone under k3000")).toBe("commercial");
  });
  it("never scores without real data", () => {
    expect(opportunityScore({ impressions: null, clicks: null, position: null, intent: "transactional" })).toBeNull();
    expect(opportunityScore({ impressions: 500, clicks: 2, position: 8, intent: "transactional" })).toBeGreaterThan(opportunityScore({ impressions: 500, clicks: 2, position: 8, intent: "informational" })!);
  });
  it("seeds hypotheses without metrics", () => {
    const seeds = seedKeywords([{ slug: "agro", name: "Agro & Farming", path: "/agro" }], [{ id: 36, name: "Day-Old Broiler Chicks (50-pack)", categorySlug: "agro" }]);
    expect(seeds.every((s) => s.confidence === "hypothesis")).toBe(true);
    expect(seeds.map((s) => s.keyword)).toEqual(expect.arrayContaining(["peza", "agro and farming prices in zambia", "day-old broiler chicks price in zambia"]));
    expect(new Set(seeds.map((s) => s.keyword)).size).toBe(seeds.length);
  });
  it("rolls up Search Console rows", () => {
    const [q] = aggregateQueries([{ query: "a", page: "/x", clicks: 1, impressions: 10, position: 4 }, { query: "a", page: "/y", clicks: 1, impressions: 30, position: 8 }]);
    expect(q).toEqual({ query: "a", clicks: 2, impressions: 40, position: 7, topPage: "/y" });
  });
});
