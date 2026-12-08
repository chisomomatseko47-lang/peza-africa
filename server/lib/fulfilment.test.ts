import { describe, it, expect } from "vitest";
import { canApply, isMultiSellerOrder, readyForPickup, refusalReason, rollupOrderStatus, vendorShareStatus, buyerStatusNotice, BUYER_TEMPLATES } from "./fulfilment.js";

const base = { orderStatus: "processing", riderAssigned: false, isMultiSeller: false, isCashOnDelivery: true, cashCollected: false };

describe("item transitions", () => {
  it("packs only pending items, ships pending or packed, delivers only shipped", () => {
    expect(canApply("pack", "pending")).toBe(true);
    expect(canApply("pack", "packed")).toBe(false);
    expect(canApply("ship", "pending")).toBe(true);
    expect(canApply("ship", "packed")).toBe(true);
    expect(canApply("ship", "delivered")).toBe(false);
    expect(canApply("deliver", "packed")).toBe(false);
    expect(canApply("deliver", "shipped")).toBe(true);
  });
});

describe("refusalReason", () => {
  it("allows packing a processing order", () => {
    expect(refusalReason({ ...base, action: "pack", myItemStatuses: ["pending"] })).toBeNull();
  });
  it("refuses unconfirmed or finished orders", () => {
    expect(refusalReason({ ...base, orderStatus: "pending", action: "pack", myItemStatuses: ["pending"] })).toMatch(/confirmed/);
    expect(refusalReason({ ...base, orderStatus: "cancelled", action: "pack", myItemStatuses: ["pending"] })).toMatch(/cancelled/);
  });
  it("leaves delivery to the rider when one is assigned", () => {
    expect(refusalReason({ ...base, riderAssigned: true, action: "ship", myItemStatuses: ["packed"] })).toMatch(/rider/);
    expect(refusalReason({ ...base, riderAssigned: true, action: "pack", myItemStatuses: ["pending"] })).toBeNull();
  });
  it("requires payment confirmation for cash on delivery", () => {
    expect(refusalReason({ ...base, action: "deliver", myItemStatuses: ["shipped"] })).toMatch(/payment/);
    expect(refusalReason({ ...base, cashCollected: true, action: "deliver", myItemStatuses: ["shipped"] })).toBeNull();
    expect(refusalReason({ ...base, isCashOnDelivery: false, action: "deliver", myItemStatuses: ["shipped"] })).toBeNull();
  });
  it("refuses when no item can move", () => {
    expect(refusalReason({ ...base, action: "deliver", cashCollected: true, myItemStatuses: ["pending"] })).toMatch(/can't be marked delivered/);
    expect(refusalReason({ ...base, action: "pack", myItemStatuses: [] })).toMatch(/yours/);
  });
});

describe("rollupOrderStatus", () => {
  it("waits until every vendor has shipped", () => {
    expect(rollupOrderStatus("processing", ["shipped", "packed"])).toBeNull();
    expect(rollupOrderStatus("processing", ["shipped", "shipped"])).toBe("shipped");
  });
  it("delivers once everything is delivered", () => {
    expect(rollupOrderStatus("shipped", ["delivered", "shipped"])).toBeNull();
    expect(rollupOrderStatus("shipped", ["delivered", "delivered"])).toBe("delivered");
    expect(rollupOrderStatus("processing", ["delivered"])).toBe("delivered");
  });
  it("ignores cancelled items and never repeats or goes backwards", () => {
    expect(rollupOrderStatus("processing", ["shipped", "cancelled"])).toBe("shipped");
    expect(rollupOrderStatus("shipped", ["shipped"])).toBeNull();
    expect(rollupOrderStatus("delivered", ["shipped"])).toBeNull();
    expect(rollupOrderStatus("processing", ["cancelled"])).toBeNull();
  });
});

describe("vendorShareStatus", () => {
  it("is the least advanced item", () => {
    expect(vendorShareStatus(["shipped", "packed"])).toBe("packed");
    expect(vendorShareStatus(["delivered", "delivered"])).toBe("delivered");
    expect(vendorShareStatus(["cancelled"])).toBe("cancelled");
  });
});

describe("buyerStatusNotice", () => {
  it("reminds cash-on-delivery buyers to have the money ready", () => {
    const n = buyerStatusNotice({ orderId: 1, orderNumber: "ORD-1", total: "4237", newStatus: "shipped", buyerPhone: "+260977123456", isCashOnDelivery: true });
    expect(n.templateName).toBe(BUYER_TEMPLATES.shipped);
    expect(n.templateParams?.params).toEqual(["ORD-1", "K4,237"]);
    expect(n.templateParams?.fallbackText).toMatch(/K4,237 ready/);
  });
  it("sends a thank-you on delivery", () => {
    const n = buyerStatusNotice({ orderId: 1, orderNumber: "ORD-1", total: "433", newStatus: "delivered", buyerPhone: null, isCashOnDelivery: true });
    expect(n.templateName).toBe(BUYER_TEMPLATES.delivered);
    expect(n.templateParams?.fallbackText).toMatch(/delivered/);
  });
});

describe("delivery rule", () => {
  it("lets a single seller deliver, sends multi-seller orders to a rider", () => {
    expect(isMultiSellerOrder(["a", "a"])).toBe(false);
    expect(isMultiSellerOrder(["a", "b"])).toBe(true);
    expect(isMultiSellerOrder(["a", null])).toBe(true);
    expect(refusalReason({ ...base, isMultiSeller: true, action: "ship", myItemStatuses: ["packed"] })).toMatch(/other sellers/);
    expect(refusalReason({ ...base, isMultiSeller: true, action: "pack", myItemStatuses: ["pending"] })).toBeNull();
  });
  it("is ready for pickup once every seller has packed", () => {
    expect(readyForPickup([{ fulfillmentStatus: "packed", vendorId: "a" }, { fulfillmentStatus: "pending", vendorId: "b" }])).toBe(false);
    expect(readyForPickup([{ fulfillmentStatus: "packed", vendorId: "a" }, { fulfillmentStatus: "pending", vendorId: null }])).toBe(true);
  });
});
