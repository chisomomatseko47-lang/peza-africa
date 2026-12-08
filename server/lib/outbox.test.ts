import { describe, it, expect } from "vitest";
import { backoffMinutes, nextState, buildOrderNotifications, TEMPLATES } from "./outbox.js";

const order = { id: 7, orderNumber: "ORD-1", total: "1350.00", deliveryAddress: "Plot 4, Kabulonga", deliveryPhone: "+260977123456" };

describe("retry policy", () => {
  it("backs off 1, 5, 15, 60, then 240 minutes", () => {
    expect([1, 2, 3, 4, 5, 6, 9].map(backoffMinutes)).toEqual([1, 5, 15, 60, 240, 240, 240]);
  });
  const now = new Date("2026-12-02T10:00:00Z");
  it("marks success as sent", () => {
    expect(nextState({ ok: true, messageId: "wamid.1" }, 1, 5, now).status).toBe("sent");
  });
  it("kills permanent failures immediately", () => {
    const n = nextState({ ok: false, permanent: true, error: "code_131026" }, 1, 5, now);
    expect(n.status).toBe("dead");
  });
  it("retries transient failures with backoff and keeps the attempt count", () => {
    const n = nextState({ ok: false, permanent: false, error: "provider_5xx" }, 2, 5, now);
    expect(n.status).toBe("failed");
    expect(n.nextAttemptAt.getTime() - now.getTime()).toBe(5 * 60_000);
  });
  it("gives up after max attempts", () => {
    expect(nextState({ ok: false, permanent: false, error: "timeout" }, 5, 5, now).status).toBe("dead");
  });
  it("does not burn an attempt when the provider is not configured yet", () => {
    const n = nextState({ ok: false, permanent: false, notConfigured: true, error: "meta_not_configured" }, 1, 5, now);
    expect(n.status).toBe("failed");
    expect(n.attempts).toBe(0);
  });
});

describe("buildOrderNotifications", () => {
  const ops = "+260970000000";
  it("sends each vendor only their own lines and alerts ops", () => {
    const rows = buildOrderNotifications({
      order,
      lines: [
        { productName: "Rice 25kg", quantity: 1, total: "400.00", vendorPhone: "+260971111111" },
        { productName: "Cooking oil", quantity: 2, total: "300.00", vendorPhone: "+260972222222" },
      ],
      buyerPhone: "+260977123456", opsPhone: ops, notifyBuyer: true,
    });
    const vendors = rows.filter((r) => r.recipientRole === "vendor");
    expect(vendors.map((v) => v.recipientPhone).sort()).toEqual(["+260971111111", "+260972222222"]);
    expect(vendors[0].templateParams!.params[1]).not.toMatch(/Cooking oil.*Rice|Rice.*Cooking oil/);
    expect(rows.some((r) => r.recipientRole === "ops" && r.recipientPhone === ops)).toBe(true);
    expect(rows.some((r) => r.recipientRole === "buyer" && r.templateName === TEMPLATES.buyerConfirm)).toBe(true);
  });
  it("routes lines with no vendor phone to ops so no order is un-notified", () => {
    const rows = buildOrderNotifications({
      order, lines: [{ productName: "Marketplace item", quantity: 1, total: "100.00", vendorPhone: null }],
      buyerPhone: null, opsPhone: ops, notifyBuyer: false,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ recipientRole: "ops", recipientPhone: ops, templateName: TEMPLATES.opsAlert });
  });
  it("skips the buyer message for WhatsApp orders (answered in chat)", () => {
    const rows = buildOrderNotifications({ order, lines: [{ productName: "X", quantity: 1, total: "1.00", vendorPhone: "+260971111111" }], buyerPhone: "+260977123456", opsPhone: null, notifyBuyer: false });
    expect(rows.some((r) => r.recipientRole === "buyer")).toBe(false);
  });
});
