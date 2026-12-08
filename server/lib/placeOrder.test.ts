import { describe, it, expect } from "vitest";
import { TRPCError } from "@trpc/server";
import { assertPaymentMethodEnabled, createOrderInput } from "./placeOrder.js";

describe("order input and payment enforcement", () => {
  const base = { deliveryAddress: "Plot 4, Kabulonga", deliveryPhone: "0977123456", items: [{ productId: 1, quantity: 2 }] };
  it("accepts Cash on Delivery", () => {
    expect(() => assertPaymentMethodEnabled("CASH_ON_DELIVERY")).not.toThrow();
    expect(createOrderInput.safeParse({ ...base, paymentMethod: "CASH_ON_DELIVERY" }).success).toBe(true);
  });
  it.each(["AIRTEL", "MTN", "ZAMTEL", "WALLET"])("rejects %s with a friendly 400", (m) => {
    try { assertPaymentMethodEnabled(m); throw new Error("should have thrown"); }
    catch (e) { expect(e).toBeInstanceOf(TRPCError); expect((e as TRPCError).code).toBe("BAD_REQUEST"); expect((e as TRPCError).message).toMatch(/coming soon/i); }
  });
  it("rejects unknown methods at validation", () => {
    expect(createOrderInput.safeParse({ ...base, paymentMethod: "BITCOIN" }).success).toBe(false);
  });
  it("validates quantities, items and address length", () => {
    const ok = { ...base, paymentMethod: "CASH_ON_DELIVERY" };
    expect(createOrderInput.safeParse({ ...ok, items: [] }).success).toBe(false);
    expect(createOrderInput.safeParse({ ...ok, items: [{ productId: 1, quantity: 0 }] }).success).toBe(false);
    expect(createOrderInput.safeParse({ ...ok, items: [{ productId: 1, quantity: 1.5 }] }).success).toBe(false);
    expect(createOrderInput.safeParse({ ...ok, deliveryAddress: "ab" }).success).toBe(false);
  });
});
