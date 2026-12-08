import { describe, it, expect } from "vitest";
import { SESSION_TIMEOUT_MS, newRefCode, parseRefLabel, parseTouch, refLabel, startsNewSession, whatsappText, withUtm } from "./attribution";

describe("parseTouch", () => {
  it("reads UTM tags and normalises sources", () => {
    const t = parseTouch("https://shop.peza.africa/product/3?utm_source=FB&utm_medium=social&utm_campaign=Dec_Sale&utm_term=Phones");
    expect(t).toMatchObject({ channelGroup: "social", source: "facebook", medium: "social", campaign: "dec_sale", term: "phones", landingPath: "/product/3" });
  });
  it("separates paid from organic", () => {
    expect(parseTouch("https://shop.peza.africa/?utm_source=google&utm_medium=cpc").channelGroup).toBe("paid_search");
    expect(parseTouch("https://shop.peza.africa/?utm_source=instagram&utm_medium=paid_social").channelGroup).toBe("paid_social");
    expect(parseTouch("https://shop.peza.africa/?utm_source=whatsapp&utm_medium=catalog").channelGroup).toBe("whatsapp");
  });
  it("classifies referrers when there are no tags", () => {
    expect(parseTouch("https://shop.peza.africa/", "https://www.google.co.zm/").channelGroup).toBe("organic_search");
    expect(parseTouch("https://shop.peza.africa/", "https://chatgpt.com/").source).toBe("chatgpt");
    expect(parseTouch("https://shop.peza.africa/", "https://www.perplexity.ai/search").channelGroup).toBe("ai_search");
    expect(parseTouch("https://shop.peza.africa/", "https://gemini.google.com/app").source).toBe("gemini");
    expect(parseTouch("https://shop.peza.africa/", "https://l.facebook.com/").source).toBe("facebook");
    expect(parseTouch("https://shop.peza.africa/", "https://www.tiktok.com/").source).toBe("tiktok");
    expect(parseTouch("https://shop.peza.africa/", "https://www.peza.africa/").channelGroup).toBe("direct");
    expect(parseTouch("https://shop.peza.africa/", "https://zambianblog.example/post").channelGroup).toBe("referral");
  });
  it("uses click IDs", () => {
    expect(parseTouch("https://shop.peza.africa/?gclid=abc")).toMatchObject({ channelGroup: "paid_search", source: "google", clickIdType: "gclid" });
    expect(parseTouch("https://shop.peza.africa/?fbclid=abc", "https://l.instagram.com/")).toMatchObject({ channelGroup: "social", source: "instagram" });
  });
  it("keeps the category in the landing path", () => expect(parseTouch("https://shop.peza.africa/shop?cat=agro&x=1").landingPath).toBe("/shop?cat=agro"));
});

describe("sessions", () => {
  const prev = { lastSeen: 1_000, touch: { source: "google", campaign: null, channelGroup: "organic_search" as const } };
  it("continues a visit on in-app navigation", () => expect(startsNewSession(parseTouch("/cart"), prev, 2_000)).toBe(false));
  it("starts a new visit after 30 minutes", () => expect(startsNewSession(parseTouch("/cart"), prev, 1_000 + SESSION_TIMEOUT_MS + 1)).toBe(true));
  it("starts a new visit for a new campaign", () => expect(startsNewSession(parseTouch("/?utm_source=tiktok&utm_campaign=x"), prev, 2_000)).toBe(true));
});

describe("WhatsApp ref codes", () => {
  it("round-trips through a message", () => {
    const code = newRefCode();
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    expect(parseRefLabel(whatsappText("Hi! Is it available?", code, 36))).toEqual({ refCode: code, productId: 36 });
    expect(parseRefLabel(`hello ${refLabel(code)}`)).toEqual({ refCode: code, productId: null });
  });
  it("ignores messages without a ref", () => {
    expect(parseRefLabel("Hi PEZA")).toBeNull();
    expect(parseRefLabel("PZ-36-ABC")).toBeNull();
  });
  it("leaves the message alone without a code", () => expect(whatsappText("Hi", null)).toBe("Hi"));
});

describe("withUtm", () => {
  it("adds consistent tags", () => {
    const u = new URL(withUtm("https://shop.peza.africa/product/1", { source: "Instagram", medium: "social", campaign: "Dec Sale 2026" }));
    expect(u.searchParams.get("utm_source")).toBe("instagram");
    expect(u.searchParams.get("utm_campaign")).toBe("dec_sale_2026");
  });
});
