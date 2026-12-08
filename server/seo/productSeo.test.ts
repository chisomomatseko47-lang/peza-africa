import { describe, it, expect } from "vitest";
import { aiDescription, introducesNewFacts, templateProposal, type ProductFacts } from "./productSeo.js";

const p: ProductFacts = { id: 36, name: "Day-Old Broiler Chicks (50-pack)", description: "Healthy vaccinated broiler chicks", price: "850", comparePrice: null, image: "https://images.unsplash.com/x", stock: 10, categorySlug: "agro", categoryName: "Agro & Farming", vendor: "PEZA Farms", slug: null };

describe("fact guard", () => {
  it("rejects invented numbers and claims", () => {
    expect(introducesNewFacts("Chicks, 50-pack, K850", "50 healthy chicks for K850")).toEqual([]);
    expect(introducesNewFacts("Chicks, 50-pack, K850", "100 chicks with a 12 month warranty")).toEqual(['number "100"', 'number "12"', 'claim "warranty"']);
    expect(introducesNewFacts("A phone", "The best genuine phone")).toEqual(['claim "best"', 'claim "genuine"']);
  });
});

describe("templateProposal", () => {
  it("keeps facts and builds links and schema", () => {
    const t = templateProposal(p, [{ id: 37, name: "Layer Feed" }], ["Agro & Farming"]);
    expect(t.seoTitle.length).toBeLessThanOrEqual(60);
    expect(t.seoTitle).toContain("K850");
    expect(t.h1).toBe(p.name);
    expect(t.description).toBeNull();
    expect(t.internalLinks).toEqual([{ href: "/agro", anchor: "Agro & Farming prices in Zambia" }, { href: "/product/37", anchor: "Layer Feed" }]);
    expect(JSON.stringify(t.structuredData)).not.toContain("aggregateRating");
  });
});

describe("aiDescription", () => {
  const reply = (text: string) => (async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ description: text }) }] } }] }))) as unknown as typeof fetch;
  it("is skipped without a key", async () => expect(await aiDescription(p, {})).toBeNull());
  it("keeps a draft that only uses the facts", async () => {
    expect(await aiDescription(p, { GEMINI_API_KEY: "k" }, reply("Healthy vaccinated broiler chicks in a 50-pack from PEZA Farms for K850."))).toEqual({ text: "Healthy vaccinated broiler chicks in a 50-pack from PEZA Farms for K850.", model: "gemini-2.5-flash" });
  });
  it("discards a draft that invents facts", async () => {
    expect(await aiDescription(p, { GEMINI_API_KEY: "k" }, reply("Certified chicks, 98% survival rate guaranteed."))).toEqual({ rejected: ['number "98"', 'claim "Certified"', 'claim "guaranteed"'] });
  });
});
