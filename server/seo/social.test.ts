import { describe, it, expect } from "vitest";
import { PLATFORM_CAPABILITIES, hashtagCandidates, productDrafts, profileDrafts } from "./social.js";

const p = { id: 36, name: "Day-Old Broiler Chicks", price: "850", categoryName: "Agro & Farming", categorySlug: "agro", vendor: "PEZA Farms", stock: 4 };

describe("social drafts", () => {
  it("makes one draft per platform with UTM-tagged links", () => {
    const drafts = productDrafts(p, "organic_2026_12");
    expect(drafts.map((d) => d.platform)).toEqual(["facebook", "instagram", "tiktok", "whatsapp"]);
    const fb = drafts[0].body as { link: string; text: string };
    expect(new URL(fb.link).searchParams.get("utm_source")).toBe("facebook");
    expect(new URL(fb.link).searchParams.get("utm_campaign")).toBe("organic_2026_12");
    expect(fb.text).toContain("K850");
  });
  it("labels hashtags as candidates, not research", () => {
    expect(hashtagCandidates(p)).toContain("#AgroandFarmingZambia");
    expect(String((productDrafts(p, "c")[1].body as { note: string }).note)).toMatch(/candidates/);
  });
  it("never claims a platform is connected", () => {
    for (const c of Object.values(PLATFORM_CAPABILITIES)) expect(c.publishing).toMatch(/Not connected|not touched/);
  });
  it("keeps profile text within platform limits", () => {
    const d = profileDrafts({ categories: ["Electronics", "Fashion", "Groceries"] });
    expect(String((d.find((x) => x.platform === "instagram")!.body as { bio: string }).bio).length).toBeLessThanOrEqual(150);
    expect(String((d.find((x) => x.platform === "tiktok")!.body as { bio: string }).bio).length).toBeLessThanOrEqual(80);
  });
});
