import { describe, it, expect } from "vitest";
import { PAYMENT_METHODS, isPaymentMethodEnabled, DEFAULT_PAYMENT_METHOD, BOT_PAYMENT_RULES, WHATSAPP_PAYMENT_SUMMARY } from "./payments";

describe("launch payment model", () => {
  it("has Cash on Delivery as the only enabled method", () => {
    expect(PAYMENT_METHODS.filter((m) => m.enabled).map((m) => m.id)).toEqual(["CASH_ON_DELIVERY"]);
    expect(DEFAULT_PAYMENT_METHOD).toBe("CASH_ON_DELIVERY");
  });
  it("shows Airtel Money and MTN MoMo as Coming Soon and never enabled", () => {
    for (const id of ["AIRTEL", "MTN"]) {
      const m = PAYMENT_METHODS.find((x) => x.id === id)!;
      expect(m.visible && m.comingSoon && !m.enabled).toBe(true);
    }
  });
  it("rejects every non-COD method, including unknown ones", () => {
    expect(isPaymentMethodEnabled("CASH_ON_DELIVERY")).toBe(true);
    for (const id of ["AIRTEL", "MTN", "ZAMTEL", "WALLET", "BITCOIN", ""]) expect(isPaymentMethodEnabled(id)).toBe(false);
  });
  it("never claims automatic collection in bot wording", () => {
    expect(BOT_PAYMENT_RULES).toMatch(/Never say money is collected automatically/);
    expect(WHATSAPP_PAYMENT_SUMMARY).toMatch(/coming soon/i);
    expect(WHATSAPP_PAYMENT_SUMMARY).not.toMatch(/collected automatically|dial \*|pay via airtel/i);
  });
});
