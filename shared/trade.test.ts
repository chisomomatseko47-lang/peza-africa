import { describe, it, expect } from "vitest";
import {
  cents, decimal, pct, formatUsd, formatNgwee, validateTiers, priceForQuantity, lowestUnitPrice, shipmentSize,
  quoteTotals, rankQuotes, planMilestones, canTransition, nextStatuses, settlementFor, landedCost, LANDED_COST_DEFAULTS,
  type PriceTier, type LandedCostInput,
} from "./trade";

const ladder: PriceTier[] = [
  { minQty: 100, maxQty: 499, unitPriceUsd: "2.40" },
  { minQty: 500, maxQty: 1999, unitPriceUsd: "2.10" },
  { minQty: 2000, maxQty: null, unitPriceUsd: "1.85" },
];

describe("money helpers", () => {
  it("parses and formats without float drift", () => {
    expect(cents("0.1") + cents("0.2")).toBe(cents("0.3"));
    expect(cents("12")).toBe(1200);
    expect(cents("1.999")).toBe(199); // truncates past 2 dp, never rounds up money
    expect(cents("abc")).toBeNaN();
    expect(cents("")).toBeNaN();
    expect(decimal(123450)).toBe("1234.50");
    expect(decimal(-5)).toBe("-0.05");
  });
  it("applies percentages half-up in integer maths", () => {
    expect(pct(10_000, 16)).toBe(1600);
    expect(pct(333, 16)).toBe(53); // 53.28
    expect(pct(1000, 2.5)).toBe(25);
  });
  it("formats safely", () => {
    expect(formatUsd("1234.5")).toBe("$1,234.50");
    expect(formatUsd("nope")).toBe("$0.00");
    expect(formatUsd(null)).toBe("$0.00");
    expect(formatNgwee(123456)).toBe("K1,234.56");
    expect(formatNgwee(NaN)).toBe("K0.00");
  });
});

describe("tiered pricing & MOQ", () => {
  it("accepts a well-formed ladder", () => {
    expect(validateTiers(ladder, 100)).toEqual([]);
  });
  it("rejects gaps, overlaps, rising prices and a first tier off the MOQ", () => {
    expect(validateTiers(ladder, 50)).toContain("The first tier must start at the minimum order quantity (50).");
    const gap = [{ ...ladder[0] }, { ...ladder[1], minQty: 600 }, ladder[2]];
    expect(validateTiers(gap, 100).join(" ")).toMatch(/Tier 2 must start at 500/);
    const rising = [ladder[0], { ...ladder[1], unitPriceUsd: "2.50" }, ladder[2]];
    expect(validateTiers(rising, 100).join(" ")).toMatch(/can't be higher/);
    const openMiddle = [ladder[0], { ...ladder[1], maxQty: null }, ladder[2]];
    expect(validateTiers(openMiddle, 100).join(" ")).toMatch(/only the last tier can be open-ended/);
    expect(validateTiers([], 10)).toContain("Add at least one price tier.");
    expect(validateTiers([{ minQty: 10, maxQty: null, unitPriceUsd: "0" }], 10).join(" ")).toMatch(/above \$0/);
  });
  it("prices a quantity from the right tier and points to the next price break", () => {
    const q = priceForQuantity(ladder, 100, 750);
    expect(q).toMatchObject({ ok: true, unitPriceUsd: "2.10", totalUsd: "1575.00", tierIndex: 1, nextTier: { minQty: 2000, unitPriceUsd: "1.85" } });
    expect(priceForQuantity(ladder, 100, 5000)).toMatchObject({ ok: true, unitPriceUsd: "1.85", totalUsd: "9250.00", nextTier: null });
    expect(priceForQuantity(ladder, 100, 499)).toMatchObject({ ok: true, unitPriceUsd: "2.40" });
  });
  it("enforces the MOQ and rejects nonsense quantities", () => {
    expect(priceForQuantity(ladder, 100, 60)).toMatchObject({ ok: false, reason: "below_moq", message: "Minimum order is 100. Add 40 more." });
    expect(priceForQuantity(ladder, 100, 1.5)).toMatchObject({ ok: false, reason: "invalid_quantity" });
    expect(priceForQuantity([], 1, 10)).toMatchObject({ ok: false, reason: "no_tiers" });
    expect(priceForQuantity([{ minQty: 10, maxQty: 99, unitPriceUsd: "1" }], 10, 100)).toMatchObject({ ok: false, reason: "above_max" });
  });
  it("finds the headline price", () => {
    expect(lowestUnitPrice(ladder)).toBe("1.85");
    expect(lowestUnitPrice([])).toBeNull();
  });
});

describe("shipment size", () => {
  const spec = { unitsPerCarton: 50, cartonLengthCm: 60, cartonWidthCm: 40, cartonHeightCm: 40, cartonWeightKg: 12, unitWeightKg: 0.2 };
  it("rounds cartons up and computes CBM and chargeable air weight", () => {
    const s = shipmentSize(spec, 120)!;
    expect(s.cartons).toBe(3);
    expect(s.cbm).toBe(0.288);
    expect(s.grossKg).toBe(36);
    expect(s.volumetricAirKg).toBe(48); // 288 000 cm³ / 6000
    expect(s.chargeableAirKg).toBe(48);
  });
  it("falls back to unit weight and returns null without carton dimensions", () => {
    expect(shipmentSize({ ...spec, cartonWeightKg: null }, 100)!.grossKg).toBe(20);
    expect(shipmentSize({ ...spec, cartonHeightCm: null }, 100)).toBeNull();
  });
});

describe("quotes", () => {
  it("totals goods + freight + insurance", () => {
    expect(quoteTotals({ unitPriceUsd: "2.10", quantity: 1000, freightUsd: "450", insuranceUsd: "25.50" })).toEqual({ goodsCents: 210_000, freightCents: 45_000, insuranceCents: 2_550, totalCents: 257_550 });
  });
  it("ranks cheapest first and flags best and fastest", () => {
    const ranked = rankQuotes([
      { id: "a", unitPriceUsd: "2.00", quantity: 100, freightUsd: "100", insuranceUsd: "0", leadTimeDays: 30 },
      { id: "b", unitPriceUsd: "1.80", quantity: 100, freightUsd: "50", insuranceUsd: "0", leadTimeDays: 12 },
    ]);
    expect(ranked.map((q) => q.id)).toEqual(["b", "a"]);
    expect(ranked[0]).toMatchObject({ best: true, fastest: true, totalCents: 23_000 });
    expect(ranked[1]).toMatchObject({ best: false, fastest: false });
  });
});

describe("escrow milestones & order states", () => {
  it("splits the total so parts always add up exactly", () => {
    const m = planMilestones(100_001, 30);
    expect(m.map((x) => x.amountCents)).toEqual([30_000, 70_001]);
    expect(m[0].amountCents + m[1].amountCents).toBe(100_001);
    expect(planMilestones(5000, 100)).toHaveLength(1);
    expect(() => planMilestones(0, 30)).toThrow();
    expect(() => planMilestones(100, 5)).toThrow();
  });

  const awaiting = [{ kind: "deposit" as const, status: "awaiting_funds" as const }, { kind: "balance" as const, status: "awaiting_funds" as const }];
  const depositIn = [{ kind: "deposit" as const, status: "funded" as const }, { kind: "balance" as const, status: "awaiting_funds" as const }];
  const allIn = [{ kind: "deposit" as const, status: "funded" as const }, { kind: "balance" as const, status: "funded" as const }];

  it("only starts production once PEZA has confirmed the deposit", () => {
    expect(canTransition({ from: "pending_deposit", to: "in_production", actor: "admin", milestones: awaiting })).toMatchObject({ ok: false });
    expect(canTransition({ from: "pending_deposit", to: "in_production", actor: "supplier", milestones: depositIn })).toMatchObject({ ok: false, message: "Only the admin can do that." });
    expect(canTransition({ from: "pending_deposit", to: "in_production", actor: "admin", milestones: depositIn })).toEqual({ ok: true });
  });
  it("blocks shipping until the balance is in escrow, and needs a tracking number", () => {
    expect(canTransition({ from: "in_production", to: "shipped", actor: "supplier", milestones: depositIn, trackingRef: "MSKU123" })).toMatchObject({ ok: false });
    expect(canTransition({ from: "in_production", to: "shipped", actor: "supplier", milestones: allIn })).toMatchObject({ ok: false, message: expect.stringMatching(/tracking/) });
    expect(canTransition({ from: "in_production", to: "shipped", actor: "supplier", milestones: allIn, trackingRef: "MSKU123" })).toEqual({ ok: true });
  });
  it("lets the buyer confirm delivery and accept, and either side dispute with a reason", () => {
    expect(canTransition({ from: "shipped", to: "delivered", actor: "buyer", milestones: allIn })).toEqual({ ok: true });
    expect(canTransition({ from: "shipped", to: "delivered", actor: "supplier", milestones: allIn })).toMatchObject({ ok: false });
    expect(canTransition({ from: "delivered", to: "completed", actor: "buyer", milestones: allIn })).toEqual({ ok: true });
    expect(canTransition({ from: "shipped", to: "disputed", actor: "buyer", milestones: allIn })).toMatchObject({ ok: false, message: "Give a short reason." });
    expect(canTransition({ from: "shipped", to: "disputed", actor: "buyer", milestones: allIn, note: "Wrong colour" })).toEqual({ ok: true });
    expect(canTransition({ from: "delivered", to: "disputed", actor: "supplier", milestones: allIn, note: "x" })).toMatchObject({ ok: false });
  });
  it("leaves dispute resolution to PEZA and never reopens final states", () => {
    expect(nextStatuses("disputed", "buyer")).toEqual([]);
    expect(nextStatuses("disputed", "admin")).toEqual(["in_production", "shipped", "delivered", "completed", "cancelled"]);
    expect(nextStatuses("completed", "admin")).toEqual([]);
    expect(nextStatuses("cancelled", "admin")).toEqual([]);
    expect(nextStatuses("pending_deposit", "buyer")).toEqual(["cancelled"]);
    expect(canTransition({ from: "completed", to: "disputed", actor: "buyer", milestones: allIn, note: "late" })).toMatchObject({ ok: false });
  });
  it("releases on completion and refunds on cancellation", () => {
    expect(settlementFor("completed")).toBe("release");
    expect(settlementFor("cancelled")).toBe("refund");
    expect(settlementFor("shipped")).toBeNull();
  });
});

describe("landed cost", () => {
  const base: LandedCostInput = {
    quantity: 1000, goodsUsd: "2100", freightUsd: "450", insuranceUsd: "", fxRate: "27.50",
    clearingZmw: "3500", localDeliveryZmw: "1200", ...LANDED_COST_DEFAULTS,
  };

  it("computes CIF, VDP, duty, VAT on the duty-inclusive value and per-unit cost", () => {
    const r = landedCost(base);
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.insuranceUsdCents).toBe(2550); // 1% of $2,550
    expect(r.cifUsdCents).toBe(257_550); // $2,575.50
    expect(r.vdpNgwee).toBe(7_082_625); // × 27.50 = K70,826.25
    expect(r.dutyNgwee).toBe(1_770_656); // 25%, half-up
    expect(r.exciseNgwee).toBe(0);
    expect(r.vatNgwee).toBe(1_416_525); // 16% of K88,532.81
    expect(r.totalNgwee).toBe(7_082_625 + 1_770_656 + 1_416_525 + 350_000 + 120_000);
    expect(r.perUnitNgwee).toBe(Math.round(r.totalNgwee / 1000));
    expect(r.lines.map((l) => l.key)).toEqual(["vdp", "duty", "vat", "clearing", "delivery"]);
  });
  it("uses a typed insurance amount and stacks excise before VAT", () => {
    const r = landedCost({ ...base, insuranceUsd: "0", exciseRatePct: 10, dutyRatePct: 0, freightUsd: "0", goodsUsd: "100", fxRate: "20", clearingZmw: "", localDeliveryZmw: "" });
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.vdpNgwee).toBe(200_000);
    expect(r.exciseNgwee).toBe(20_000);
    expect(r.vatNgwee).toBe(35_200); // 16% of 220 000
    expect(r.totalNgwee).toBe(255_200);
  });
  it("explains bad input instead of returning NaN", () => {
    const r = landedCost({ ...base, goodsUsd: "", fxRate: "abc", vatRatePct: 120, quantity: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual([
      "Quantity must be a whole number of at least 1.",
      "Enter the goods value in USD.",
      "Enter today's exchange rate (Kwacha per US dollar).",
      "VAT rate must be between 0 and 100%.",
    ]);
  });
});
