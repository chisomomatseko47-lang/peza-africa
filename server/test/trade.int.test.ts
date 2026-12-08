// End-to-end tests for the Suppliers Hub against a real Postgres (PGlite) with
// every migration applied. Drives the tRPC router exactly as the app does:
// supplier onboarding → verification → product tiers → RFQ → quotes → accept →
// escrow milestones → shipping → completion, plus who may see and do what.
import { describe, it, expect, beforeAll } from "vitest";
import { sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { createTestDb } from "./pgliteDb.js";
import { appRouter } from "../router.js";
import { rows, one } from "../lib/sql.js";
import { setAiForTests } from "../lib/ai.js";
import { lusakaToday } from "../routers/trade.js";

type Db = Awaited<ReturnType<typeof createTestDb>>["db"];
let db: Db;
const users: Record<string, { id: string; role: string; name: string; email: string; phone: string | null; businessName: string | null }> = {};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const as = (who: string | null) => appRouter.createCaller({ user: who ? (users[who] as any) : null, db: db as any, ip: `test-${who ?? "anon"}` });
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);

async function addUser(key: string, role = "customer") {
  const id = randomUUID();
  await db.execute(sql`insert into profiles (id, name, email, role) values (${id}, ${key + " Phiri"}, ${key + "@example.test"}, ${role})`);
  users[key] = { id, role, name: `${key} Phiri`, email: `${key}@example.test`, phone: null, businessName: null };
}

const product = (over: Record<string, unknown> = {}) => ({
  title: "20000mAh Power Bank, USB-C PD", description: "Fast-charge power bank with LED display.", category: "electronics" as const, hsCode: "8507.60",
  images: [], moq: 100, unit: "piece" as const, unitWeightKg: 0.4, unitsPerCarton: 50, cartonLengthCm: 60, cartonWidthCm: 40, cartonHeightCm: 40, cartonWeightKg: 21,
  incoterms: ["FOB", "CIF"] as ("FOB" | "CIF")[], originPort: "Shenzhen", leadTimeDaysMin: 12, leadTimeDaysMax: 20, sampleAvailable: true, samplePriceUsd: "25",
  status: "active" as const,
  tiers: [{ minQty: 100, maxQty: 499, unitPriceUsd: "6.80" }, { minQty: 500, maxQty: null, unitPriceUsd: "6.10" }],
  ...over,
});

beforeAll(async () => {
  ({ db } = await createTestDb());
  setAiForTests({ name: "off", isConfigured: () => false, generate: async () => null });
  for (const [k, r] of [["admin", "admin"], ["buyer", "customer"], ["buyer2", "customer"], ["factory", "customer"], ["trader", "customer"], ["nobody", "customer"]] as const) await addUser(k, r);
}, 60_000);

describe("Suppliers Hub, end to end", () => {
  let factoryId = 0, traderId = 0, productId = 0, rfqId = 0, factoryQuote = 0, traderQuote = 0, orderId = 0, threadId = 0;

  it("migration keeps the legacy directory and marks old rows unverified", async () => {
    const legacy = await rows<{ tier: string; slug: string }>(db, sql`select verification_tier as tier, slug from suppliers where owner_id is null`);
    expect(legacy.length).toBeGreaterThan(0);
    expect(legacy.every((s) => s.tier === "unverified" && !!s.slug)).toBe(true);
  });

  it("a supplier signs up unverified; its products stay hidden until PEZA verifies it", async () => {
    factoryId = (await as("factory").trade.saveSupplier({ name: "Shenzhen Volt Power Co", businessType: "manufacturer", country: "China", city: "Shenzhen", category: "electronics", description: "Power banks", exportMarkets: ["Zambia"], languages: ["en", "zh"] })).id;
    traderId = (await as("trader").trade.saveSupplier({ name: "Dubai Solar Trading", businessType: "trading_company", country: "United Arab Emirates", city: "Dubai", category: "solar", languages: ["en", "ar"], exportMarkets: [] })).id;
    const saved = await as("factory").trade.saveProduct(product());
    productId = saved.id;
    expect(saved.visible).toBe(false);
    expect((await as(null).trade.products({ limit: 24, offset: 0 })).total).toBe(0);
    expect(await as(null).trade.product({ id: productId })).toBeNull();
    expect(await as("factory").trade.product({ id: productId })).toMatchObject({ isOwner: true, isPublic: false });
    // HS code is stored as digits only.
    expect((await one<{ hs: string }>(db, sql`select hs_code as hs from supplier_products where id = ${productId}`))!.hs).toBe("850760");
  });

  it("rejects a broken price ladder and enforces one supplier account per user", async () => {
    await expect(as("factory").trade.saveProduct(product({ moq: 50 }))).rejects.toThrow(/first tier must start at the minimum order quantity \(50\)/);
    await expect(as("factory").trade.saveProduct(product({ tiers: [{ minQty: 100, maxQty: 499, unitPriceUsd: "6.80" }, { minQty: 600, maxQty: null, unitPriceUsd: "6.10" }] }))).rejects.toThrow(/must start at 500/);
    await expect(as("nobody").trade.saveProduct(product())).rejects.toThrow(/supplier profile first/);
  });

  it("verification needs the right evidence and only admins approve it", async () => {
    await expect(as("factory").trade.submitVerification({ requestedTier: "tier_2_exporter", registrationNumber: "91440300MA5", contactName: "Li Wei", contactRole: "Director", contactPhone: "+8613800000000", documents: ["x"] })).rejects.toThrow(/export licence/);
    // Storage isn't available in tests, so seed the pending verification directly.
    const v = await one<{ id: number }>(db, sql`insert into supplier_verifications (supplier_id, submitted_by, requested_tier, registration_number, contact_name, contact_role, contact_phone, evidence_paths)
      values (${factoryId}, ${users.factory.id}, 'tier_2_exporter', '91440300MA5', 'Li Wei', 'Director', '+8613800000000', '["supplier-1/doc.pdf"]') returning id`);
    await expect(db.execute(sql`insert into supplier_verifications (supplier_id, submitted_by, requested_tier, registration_number, contact_name, contact_role, contact_phone) values (${factoryId}, ${users.factory.id}, 'tier_1_registered', 'x', 'a', 'b', 'c')`)).rejects.toThrow();
    await expect(as("factory").trade.reviewVerification({ id: v!.id, decision: "approve" })).rejects.toThrow(/Admin/);
    await expect(as("admin").trade.reviewVerification({ id: v!.id, decision: "reject" })).rejects.toThrow(/reason/);
    await as("admin").trade.reviewVerification({ id: v!.id, decision: "approve" });
    const t = await one<{ id: number }>(db, sql`insert into supplier_verifications (supplier_id, submitted_by, requested_tier, registration_number, contact_name, contact_role, contact_phone) values (${traderId}, ${users.trader.id}, 'tier_1_registered', 'DED-1234', 'Omar', 'Owner', '+971500000000') returning id`);
    await as("admin").trade.reviewVerification({ id: t!.id, decision: "approve" });
    const page = await as(null).trade.products({ limit: 24, offset: 0 });
    expect(page.total).toBe(1);
    expect(page.items[0]).toMatchObject({ id: productId, fromPriceUsd: "6.10", tier: "tier_2_exporter", moq: 100 });
    expect((await as(null).trade.products({ minTier: "tier_3_audited", limit: 24, offset: 0 })).total).toBe(0);
    expect((await as(null).trade.products({ q: "8507", limit: 24, offset: 0 })).total).toBe(1);
    const audit = await rows(db, sql`select 1 from admin_audit_log where action = 'supplier_verification_approve'`);
    expect(audit.length).toBe(2);
  });

  it("a verified business can't be renamed out from under its badge", async () => {
    await expect(as("factory").trade.saveSupplier({ name: "Totally Different Ltd", businessType: "manufacturer", country: "China", city: "Shenzhen", category: "electronics", exportMarkets: [], languages: ["en"] })).rejects.toThrow(/verified under its current name/);
  });

  it("product RFQs enforce the MOQ; open RFQs reach verified suppliers only", async () => {
    await expect(as("buyer").trade.createRfq({ productId, title: "Power banks for my shop", category: "electronics", quantity: 40, unit: "piece", incoterm: "CIF", destinationCity: "Lusaka" })).rejects.toThrow(/Minimum order is 100/);
    await expect(as("factory").trade.createRfq({ productId, title: "Buying from myself", category: "electronics", quantity: 200, unit: "piece", incoterm: "CIF", destinationCity: "Lusaka" })).rejects.toThrow(/your own business/);
    rfqId = (await as("buyer").trade.createRfq({ title: "1,000 power banks, 20000mAh", details: "Retail boxes, English manual", category: "electronics", quantity: 1000, unit: "piece", incoterm: "CIF", destinationCity: "Lusaka", targetUnitPriceUsd: "6" })).id;
    expect((await as("factory").trade.openRfqs()).map((r) => (r as { id: number }).id)).toContain(rfqId);
    await expect(as("nobody").trade.openRfqs()).rejects.toThrow(/supplier profile first/);
    await expect(as("nobody").trade.rfq({ id: rfqId })).rejects.toThrow(/not found/);
    const supplierView = await as("factory").trade.rfq({ id: rfqId });
    expect(supplierView.view).toBe("supplier");
    expect(supplierView.rfq).not.toHaveProperty("buyerId");
  });

  it("suppliers send binding quotes, posted as quote cards in the deal room", async () => {
    await expect(as("factory").trade.submitQuote({ rfqId, unitPriceUsd: "6.20", quantity: 1000, incoterm: "CIF", freightUsd: "480", insuranceUsd: "30", leadTimeDays: 18, validUntil: inDays(-1), depositPercent: 30, notes: "" })).rejects.toThrow(/valid until today/);
    const fq = await as("factory").trade.submitQuote({ rfqId, unitPriceUsd: "6.20", quantity: 1000, incoterm: "CIF", freightUsd: "480", insuranceUsd: "30", leadTimeDays: 18, validUntil: inDays(14), depositPercent: 30, notes: "Includes retail box" });
    factoryQuote = fq.id;
    threadId = fq.threadId;
    traderQuote = (await as("trader").trade.submitQuote({ rfqId, unitPriceUsd: "6.50", quantity: 1000, incoterm: "CIF", freightUsd: "300", insuranceUsd: "0", leadTimeDays: 10, validUntil: inDays(7), depositPercent: 50, notes: "" })).id;
    // A revision updates the same quote rather than adding a second one.
    const rev = await as("factory").trade.submitQuote({ rfqId, unitPriceUsd: "6.15", quantity: 1000, incoterm: "CIF", freightUsd: "480", insuranceUsd: "30", leadTimeDays: 18, validUntil: inDays(14), depositPercent: 30, notes: "Revised" });
    expect(rev).toMatchObject({ id: factoryQuote, revised: true });
    const view = await as("buyer").trade.rfq({ id: rfqId });
    expect(view.view).toBe("buyer");
    if (view.view === "buyer") expect(view.quotes.map((q) => (q as { id: number }).id)).toEqual([factoryQuote, traderQuote]);
    const room = await as("buyer").trade.thread({ id: threadId, limit: 40 });
    expect(room.messages.filter((m) => m.kind === "quote")).toHaveLength(2);
    expect(room.messages[0].quote).toMatchObject({ id: factoryQuote, unitPriceUsd: "6.15" });
    expect(room.thread.side).toBe("buyer");
  });

  it("only the two parties can read or post in a deal room", async () => {
    await expect(as("trader").trade.thread({ id: threadId, limit: 40 })).rejects.toThrow(/not found/);
    await expect(as("buyer2").trade.send({ threadId, kind: "text", body: "hi" })).rejects.toThrow(/not found/);
    await as("buyer").trade.send({ threadId, kind: "text", body: "Can you do black colour only?", language: "en" });
    await as("factory").trade.send({ threadId, kind: "text", body: "可以，黑色没问题", language: "zh" });
    await expect(as("buyer").trade.send({ threadId, kind: "voice" })).rejects.toThrow(/Attach the file/);
    const threads = await as("factory").trade.threads();
    expect(threads[0]).toMatchObject({ id: threadId, side: "supplier", lastMessagePreview: "可以，黑色没问题" });
    const msg = (await as("buyer").trade.thread({ id: threadId, limit: 40 })).messages.at(-1)!;
    await expect(as("buyer").trade.translate({ messageId: msg.id, to: "en" })).rejects.toThrow(/Translation isn't switched on/);
    setAiForTests({ name: "fake", isConfigured: () => true, generate: async () => "Yes, black is no problem" });
    expect(await as("buyer").trade.translate({ messageId: msg.id, to: "en" })).toEqual({ text: "Yes, black is no problem", cached: false });
    setAiForTests({ name: "off", isConfigured: () => false, generate: async () => null });
    expect(await as("buyer").trade.translate({ messageId: msg.id, to: "en" })).toEqual({ text: "Yes, black is no problem", cached: true });
  });

  it("accepting a quote opens an order with exact escrow milestones and closes the RFQ", async () => {
    await expect(as("buyer2").trade.acceptQuote({ quoteId: factoryQuote })).rejects.toThrow(/not found/);
    const r = await as("buyer").trade.acceptQuote({ quoteId: factoryQuote });
    orderId = r.orderId;
    expect(r.orderNumber).toBe(`PZT-${String(orderId).padStart(6, "0")}`);
    const o = await as("buyer").trade.order({ id: orderId });
    expect(o.order).toMatchObject({ status: "pending_deposit", goodsUsd: "6150.00", freightUsd: "480.00", insuranceUsd: "30.00", totalUsd: "6660.00", depositPercent: 30 });
    expect(o.milestones.map((m) => [m.kind, m.amountUsd, m.status])).toEqual([["deposit", "1998.00", "awaiting_funds"], ["balance", "4662.00", "awaiting_funds"]]);
    expect(o.next).toEqual([{ to: "cancelled", label: "Cancelled", check: { ok: true } }]);
    const quotes = await rows<{ id: number; status: string }>(db, sql`select id, status from rfq_quotes where rfq_id = ${rfqId} order by id`);
    expect(quotes).toEqual([{ id: factoryQuote, status: "accepted" }, { id: traderQuote, status: "declined" }]);
    await expect(as("buyer").trade.acceptQuote({ quoteId: traderQuote })).rejects.toThrow(/already been closed/);
    await expect(as("trader").trade.order({ id: orderId })).rejects.toThrow(/not found/);
  });

  it("escrow gates every step: deposit → production, balance → shipping, acceptance → release", async () => {
    const supplierTry = () => as("factory").trade.setOrderStatus({ id: orderId, to: "in_production" });
    await expect(supplierTry()).rejects.toThrow(/Only the admin/);
    const o = await as("admin").trade.order({ id: orderId });
    const [deposit, balance] = o.milestones;
    await expect(as("factory").trade.confirmFunds({ milestoneId: deposit.id, paymentRef: "ZANACO-123" })).rejects.toThrow(/Admin/);
    expect(await as("admin").trade.confirmFunds({ milestoneId: deposit.id, paymentRef: "ZANACO-123" })).toEqual({ ok: true, status: "in_production" });
    await expect(as("admin").trade.confirmFunds({ milestoneId: deposit.id, paymentRef: "again" })).rejects.toThrow(/already recorded/);
    await expect(as("factory").trade.setOrderStatus({ id: orderId, to: "shipped", trackingRef: "MSKU1234567" })).rejects.toThrow(/full order amount/);
    await as("admin").trade.confirmFunds({ milestoneId: balance.id, paymentRef: "AIRTEL-MM-987" });
    await expect(as("factory").trade.setOrderStatus({ id: orderId, to: "shipped" })).rejects.toThrow(/tracking/);
    await as("factory").trade.setOrderStatus({ id: orderId, to: "shipped", trackingRef: "MSKU1234567" });
    await expect(as("factory").trade.setOrderStatus({ id: orderId, to: "delivered" })).rejects.toThrow(/Only the buyer or admin/);
    await as("buyer").trade.setOrderStatus({ id: orderId, to: "delivered" });
    await expect(as("buyer").trade.setOrderStatus({ id: orderId, to: "disputed" })).rejects.toThrow(/reason/);
    await as("buyer").trade.setOrderStatus({ id: orderId, to: "disputed", note: "20 units arrived damaged" });
    await expect(as("buyer").trade.setOrderStatus({ id: orderId, to: "completed" })).rejects.toThrow(/Only the admin/);
    await expect(as("buyer").trade.setOrderStatus({ id: orderId, to: "completed", asAdmin: true })).rejects.toThrow(/Admin/);
    await as("admin").trade.setOrderStatus({ id: orderId, to: "completed", note: "Supplier credited 20 units on next order", asAdmin: true });
    const done = await as("buyer").trade.order({ id: orderId });
    expect(done.order.status).toBe("completed");
    expect(done.milestones.every((m) => m.status === "released")).toBe(true);
    expect(done.next).toEqual([]);
    expect(done.events.map((e) => [(e as { action: string }).action, (e as { toStatus: string | null }).toStatus])).toEqual([
      ["created", "pending_deposit"], ["escrow_funded", null], ["status", "in_production"], ["escrow_funded", null],
      ["status", "shipped"], ["status", "delivered"], ["status", "disputed"], ["status", "completed"], ["escrow_released", null],
    ]);
  });

  it("the order audit trail is append-only", async () => {
    // Drizzle wraps the Postgres error; the trigger's message is on the cause.
    const reason = (q: Promise<unknown>) => q.then(() => "no error", (e: { message: string; cause?: { message?: string } }) => e.cause?.message ?? e.message);
    expect(await reason(db.execute(sql`update trade_order_events set note = 'tampered' where order_id = ${orderId}`))).toMatch(/append-only/);
    expect(await reason(db.execute(sql`delete from trade_order_events where order_id = ${orderId}`))).toMatch(/append-only/);
    expect((await one<{ n: number }>(db, sql`select count(*)::int as n from trade_order_events where order_id = ${orderId}`))!.n).toBe(9);
  });

  it("cancelling before the deposit refunds nothing and notifies both sides", async () => {
    const rfq2 = (await as("buyer2").trade.createRfq({ supplierId: traderId, title: "Solar panels 450W", category: "solar", quantity: 50, unit: "piece", incoterm: "FOB", destinationCity: "Ndola" })).id;
    await expect(as("factory").trade.rfq({ id: rfq2 })).rejects.toThrow(/not found/); // sent to the trader only
    const q = await as("trader").trade.submitQuote({ rfqId: rfq2, unitPriceUsd: "72", quantity: 50, incoterm: "FOB", leadTimeDays: 7, validUntil: lusakaToday(), depositPercent: 100, notes: "", freightUsd: "0", insuranceUsd: "0" });
    const { orderId: o2 } = await as("buyer2").trade.acceptQuote({ quoteId: q.id });
    expect((await as("buyer2").trade.order({ id: o2 })).milestones).toHaveLength(1);
    await expect(as("trader").trade.setOrderStatus({ id: o2, to: "cancelled" })).rejects.toThrow(/reason/);
    await as("trader").trade.setOrderStatus({ id: o2, to: "cancelled", note: "Out of stock" });
    const n = await rows(db, sql`select 1 from notifications where user_id = ${users.buyer2.id} and type = 'trade' and title like 'Order cancelled%'`);
    expect(n.length).toBe(1);
    expect((await as("admin").trade.adminOverview())).toMatchObject({ disputes: 0, awaitingFunds: 0 });
  });
});
