import { describe, it, expect, vi } from "vitest";
vi.mock("../../db/index.js", () => ({ db: {}, schema: {} }));
const { parseErbFuel, parseRates, movement } = await import("./marketPrices.js");

const counter = (t: string, v?: string) => `<div class="elementor-counter-title">${t}</div><span ${v ? `data-to-value="${v}"` : ""}>0</span>`;
const now = new Date("2026-12-03T00:00:00Z");

describe("parseErbFuel", () => {
  it("reads each pump price", () => {
    const rows = parseErbFuel(counter("PETROL", "34.63") + counter("DIESEL", "38.18") + counter("KEROSENE", "33.94"), now);
    expect(rows.map((r) => [r.item, r.price])).toEqual([["Petrol (per litre)", "K34.63"], ["Diesel (per litre)", "K38.18"], ["Paraffin (per litre)", "K33.94"]]);
  });
  it("rejects a missing price instead of borrowing the next counter's", () => {
    expect(() => parseErbFuel(counter("PETROL") + counter("DIESEL", "38.18") + counter("KEROSENE", "33.94"), now)).toThrow("PETROL");
  });
  it("rejects an implausible price", () => {
    expect(() => parseErbFuel(counter("PETROL", "0") + counter("DIESEL", "38.18") + counter("KEROSENE", "33.94"), now)).toThrow("PETROL");
  });
});

describe("parseRates", () => {
  it("converts to kwacha per unit", () => {
    expect(parseRates({ date: "2026-12-02", usd: { zmw: 21, zar: 17.5, gbp: 0.75 } }).map((r) => r.price)).toEqual(["K21.00", "K1.20", "K28.00"]);
  });
  it("rejects incomplete data", () => {
    expect(() => parseRates({ date: "2026-12-02", usd: { zmw: 21 } })).toThrow("zar");
    expect(() => parseRates(null)).toThrow();
  });
});

describe("movement", () => {
  const prev = { price: "K33.06", change: "+1.0%", isUp: true, source: "ERB" };
  it("compares with the last published price", () => expect(movement(34.63, prev)).toEqual({ change: "+4.7%", isUp: true }));
  it("keeps the last movement when unchanged", () => expect(movement(33.06, prev)).toEqual({ change: "+1.0%", isUp: true }));
  it("does not report rounding as movement", () => expect(movement(1.2116, { price: "K1.21", change: "", isUp: null, source: "x" })).toEqual({ change: "", isUp: null }));
  it("ignores sample rows", () => expect(movement(34.63, { ...prev, source: null })).toEqual({ change: "", isUp: null }));
});
