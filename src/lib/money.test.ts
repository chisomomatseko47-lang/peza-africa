import { describe, it, expect } from "vitest";
import { formatK } from "./money";

describe("formatK", () => {
  it("formats whole and fractional kwacha with grouping", () => {
    expect(formatK(1250)).toBe("K1,250");
    expect(formatK("1250.5")).toBe("K1,250.5");
    expect(formatK(0)).toBe("K0");
    expect(formatK(1234567.891)).toBe("K1,234,567.89");
  });
  it("never prints NaN or undefined", () => {
    for (const bad of [undefined, null, NaN, "abc", Infinity, {}]) expect(formatK(bad)).toBe("K0");
  });
  it("handles negatives and fixed decimals", () => {
    expect(formatK(-50)).toBe("-K50");
    expect(formatK(12, { decimals: 2 })).toBe("K12.00");
  });
  it("never uses a dollar sign", () => {
    expect(formatK(99)).not.toMatch(/\$/);
  });
});
