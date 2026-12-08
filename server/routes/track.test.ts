import { describe, it, expect } from "vitest";
import { allow, beaconSchema, trackRoutes } from "./track.js";

const valid = { v: 1, visitorId: "22222222-2222-4222-8222-222222222222", sessionId: "11111111-1111-4111-8111-111111111111", refCode: "K7Q2MX",
  touch: { channelGroup: "organic_search", source: "google", medium: "organic", campaign: null, term: null, content: null, clickIdType: null, clickId: null, referrerHost: "google.com", landingPath: "/" },
  event: { type: "product_view", productId: 3 } };

describe("tracking beacon", () => {
  it("validates the payload", () => {
    expect(beaconSchema.safeParse(valid).success).toBe(true);
    expect(beaconSchema.safeParse({ ...valid, refCode: "bad!" }).success).toBe(false);
    expect(beaconSchema.safeParse({ ...valid, event: { type: "drop_table" } }).success).toBe(false);
  });
  it("always answers 204, even for junk, and ignores client purchase claims", async () => {
    for (const body of ["not json", JSON.stringify({ hello: 1 }), JSON.stringify({ ...valid, event: { type: "purchase", orderId: 1 } })]) {
      const res = await trackRoutes.request("/", { method: "POST", body, headers: { "content-type": "application/json" } });
      expect(res.status).toBe(204);
    }
  });
  it("rate-limits per client", () => {
    const key = `test-${Math.random()}`;
    for (let i = 0; i < 3; i++) expect(allow(key, 0, 3)).toBe(true);
    expect(allow(key, 0, 3)).toBe(false);
    expect(allow(key, 61_000, 3)).toBe(true);
  });
});
