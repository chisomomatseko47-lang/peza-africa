// End-to-end test of the WhatsApp-bot → shop catalog sync against a real
// Postgres (PGlite, every migration applied) and a fake of the bot's PostgREST API.
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { BotBusiness, BotProduct } from "../lib/botCatalogSync.js";

vi.mock("../../db/index.js", async () => {
  const { createTestDb } = await import("./pgliteDb.js");
  const schema = await import("../../db/schema.js");
  return { db: (await createTestDb()).db, schema };
});

const { db } = await import("../../db/index.js");
const { syncBotCatalog, classifyProduct, shopPhone, PLACEHOLDER_IMAGE } = await import("../lib/botCatalogSync.js");
const { appRouter } = await import("../router.js");
const { rows, one } = await import("../lib/sql.js");

// ── Fake bot database (only what the sync uses: GET with eq filters + paging, PATCH by id) ──
const bot = { businesses: [] as BotBusiness[], bot_products: [] as (BotProduct & { shop_product_id?: number | null })[] };
const patches: string[] = [];
vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
  const url = new URL(input);
  const table = url.pathname.split("/").pop() as keyof typeof bot;
  let list = [...bot[table]] as Record<string, unknown>[];
  for (const [k, v] of url.searchParams) if (v.startsWith("eq.")) list = list.filter((r) => String(r[k]) === v.slice(3));
  if ((init.method ?? "GET") === "PATCH") {
    const body = JSON.parse(String(init.body));
    for (const r of list) Object.assign(r, body);
    patches.push(String(url.searchParams.get("id")));
    return new Response(null, { status: 204 });
  }
  const offset = Number(url.searchParams.get("offset") ?? 0), limit = Number(url.searchParams.get("limit") ?? 1000);
  return Response.json(list.slice(offset, offset + limit).map((r) => ({ ...r })));
});

const biz = (over: Partial<BotBusiness> = {}): BotBusiness => ({ id: randomUUID(), name: "Mama Grace Grocery", whatsapp_number: "260971234567", category: "food", location: "Soweto Market, Lusaka", status: "active", ...over });
const prod = (b: BotBusiness, over: Partial<BotProduct> = {}): BotProduct & { shop_product_id: number | null } => ({ id: randomUUID(), business_id: b.id, name: "Fresh Tomatoes (1kg)", price: 25, is_available: true, image_url: null, description: null, category: null, shop_product_id: null, ...over });
const shopRow = (botId: string) => one<{ id: number; name: string; price: string; image: string; real_photo: string | null; category_slug: string | null; is_active: boolean; vendor_id: string; vendor: string; whatsapp_number: string }>(db, sql`select * from products where source_ref = ${"wa-bot:" + botId}`);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const publicCaller = () => appRouter.createCaller({ user: null, db: db as any, ip: "test" });

beforeAll(() => {
  process.env.BOT_SUPABASE_URL = "https://bot.example.test";
  process.env.BOT_SUPABASE_SERVICE_ROLE_KEY = "service-key";
  delete process.env.BOT_SELLERS_AUTO_APPROVE;
});
beforeEach(() => { patches.length = 0; });

describe("classifyProduct", () => {
  const b = biz(), cats = new Map([["groceries", 7]]);
  it("maps bot categories onto shop slugs, product category first", () => {
    const c = classifyProduct(prod(b), b, "v", cats);
    expect(c).toMatchObject({ kind: "list", fields: { categorySlug: "groceries", categoryId: 7, price: "25.00", image: PLACEHOLDER_IMAGE, realPhoto: null, whatsappNumber: "+260971234567" } });
    expect(classifyProduct(prod(b, { category: "hardware" }), b, "v", cats)).toMatchObject({ fields: { categorySlug: "home", categoryId: null } });
    expect(classifyProduct(prod(b), { ...b, category: "retail" }, "v", cats)).toMatchObject({ fields: { categorySlug: null } });
  });
  it("uses the seller's photo as both image and real photo", () => {
    expect(classifyProduct(prod(b, { image_url: "https://x.supabase.co/p.jpg" }), b, "v", cats)).toMatchObject({ fields: { image: "https://x.supabase.co/p.jpg", realPhoto: "https://x.supabase.co/p.jpg" } });
  });
  it("does not list services, unavailable, unpriced or inactive-seller items", () => {
    expect(classifyProduct(prod(b), { ...b, category: "services" }, "v", cats)).toEqual({ kind: "unlist", reason: "category:services" });
    expect(classifyProduct(prod(b, { is_available: false }), b, "v", cats)).toMatchObject({ kind: "unlist" });
    expect(classifyProduct(prod(b, { price: 0 }), b, "v", cats)).toEqual({ kind: "unlist", reason: "no price" });
    expect(classifyProduct(prod(b), { ...b, status: "suspended" }, "v", cats)).toMatchObject({ kind: "unlist" });
  });
  it("normalises seller numbers to E.164", () => {
    expect(shopPhone("0971234567")).toBe("+260971234567");
    expect(shopPhone("260971234567")).toBe("+260971234567");
    expect(shopPhone("")).toBeNull();
  });
});

describe("syncBotCatalog, end to end", () => {
  const grace = biz(), plumber = biz({ name: "Fix-It Plumbing", whatsapp_number: "260962222222", category: "services" });
  const tomatoes = prod(grace, { image_url: "https://bot.example.test/storage/tomato.jpg" });
  const onions = prod(grace, { name: "Onions (5kg)", price: "60.50" });
  const offer = prod(grace, { name: "Maize", price: 0 });
  const repair = prod(plumber, { name: "Leak repair", price: 150 });

  beforeAll(() => { bot.businesses.push(grace, plumber); bot.bot_products.push(tomatoes, onions, offer, repair); });

  it("dry run reports the plan and writes nothing", async () => {
    const r = await syncBotCatalog({ dryRun: true });
    expect(r).toMatchObject({ dryRun: true, inserted: 2, vendorsCreated: 2 });
    expect((await rows(db, sql`select 1 from products where source_ref is not null`)).length).toBe(0);
    expect(patches).toEqual([]);
  });

  it("with approval required, the first run creates a pending vendor and hidden products (no links yet)", async () => {
    const r = await syncBotCatalog({ autoApprove: false });
    expect(r).toMatchObject({ inserted: 2, vendorsCreated: 2, errors: [], writtenBack: 0 });
    expect(r.skipped).toEqual({ "no price": 1, "category:services": 1 });
    expect(r.links[tomatoes.id]).toBeNull();
    const t = await shopRow(tomatoes.id), o = await shopRow(onions.id);
    expect(t).toMatchObject({ name: "Fresh Tomatoes (1kg)", image: tomatoes.image_url, real_photo: tomatoes.image_url, category_slug: "groceries", vendor: "Mama Grace Grocery", whatsapp_number: "+260971234567", is_active: true });
    expect(o).toMatchObject({ image: PLACEHOLDER_IMAGE, real_photo: null, price: "60.50" });
    const vendor = await one<{ seller_status: string; role: string; phone: string }>(db, sql`select * from profiles where id = ${t!.vendor_id}`);
    expect(vendor).toMatchObject({ seller_status: "pending", role: "customer", phone: "+260971234567" });
    expect(await publicCaller().product.byId({ id: t!.id })).toBeNull(); // not shown until approved
  });

  it("once the shop approves the seller, the pages go live and ids are written back", async () => {
    const t = await shopRow(tomatoes.id);
    await db.execute(sql`update profiles set seller_status = 'approved', role = 'vendor' where id = ${t!.vendor_id}`);
    const r = await syncBotCatalog();
    expect(r).toMatchObject({ inserted: 0, updated: 0, unchanged: 2, writtenBack: 2 });
    expect(r.links[tomatoes.id]).toBe(t!.id);
    expect(tomatoes.shop_product_id).toBe(t!.id);
    expect((await publicCaller().product.byId({ id: t!.id }))?.name).toBe("Fresh Tomatoes (1kg)");
  });

  it("is idempotent", async () => {
    const r = await syncBotCatalog();
    expect(r).toMatchObject({ inserted: 0, updated: 0, deactivated: 0, writtenBack: 0, vendorsCreated: 0 });
    expect((await rows(db, sql`select 1 from products where source_ref is not null`)).length).toBe(2);
  });

  it("follows bot-side edits, sold-out toggles and deletions, without touching shop-owned fields", async () => {
    const t = await shopRow(tomatoes.id);
    await db.execute(sql`update products set featured = true, stock = 3 where id = ${t!.id}`);
    tomatoes.price = 30;
    onions.is_available = false;
    const r1 = await syncBotCatalog();
    expect(r1).toMatchObject({ updated: 1, deactivated: 1 });
    expect(onions.shop_product_id).toBeNull(); // bot stops linking a hidden page
    expect(await one(db, sql`select price, featured, stock from products where id = ${t!.id}`)).toEqual({ price: "30.00", featured: true, stock: 3 });

    bot.bot_products.splice(bot.bot_products.indexOf(tomatoes), 1);
    const r2 = await syncBotCatalog();
    expect(r2.deactivated).toBe(1);
    expect((await shopRow(tomatoes.id))?.is_active).toBe(false);
    bot.bot_products.push(tomatoes);
  });

  it("by default adopts an existing shop account with the same WhatsApp number and lists it at once", async () => {
    const existingId = randomUUID();
    await db.execute(sql`insert into profiles (id, name, phone, role) values (${existingId}, 'WhatsApp customer', '+260955555555', 'customer')`);
    const shopper = biz({ name: "Chanda Fashions", whatsapp_number: "0955555555", category: "fashion" });
    const dress = prod(shopper, { name: "Chitenge dress", price: 350 });
    bot.businesses.push(shopper); bot.bot_products.push(dress);
    const r = await syncBotCatalog({ businessId: shopper.id });
    expect(r).toMatchObject({ vendorsLinked: 1, vendorsCreated: 0, inserted: 1, businesses: 1, products: 1 });
    expect((await shopRow(dress.id))?.vendor_id).toBe(existingId);
    expect(await one(db, sql`select seller_status, role, business_name, source_ref from profiles where id = ${existingId}`)).toEqual({ seller_status: "approved", role: "vendor", business_name: "Chanda Fashions", source_ref: `wa-bot:${shopper.id}` });
    const id = (await shopRow(dress.id))!.id;
    expect(r.links[dress.id]).toBe(id);
    expect(dress.shop_product_id).toBe(id);
    expect((await publicCaller().product.byId({ id }))?.name).toBe("Chitenge dress");
  });

  it("a targeted run leaves other sellers alone", async () => {
    const before = await rows(db, sql`select id, is_active from products where source_ref is not null order by id`);
    bot.bot_products.splice(bot.bot_products.indexOf(tomatoes), 1); // would be deactivated by a full run
    await syncBotCatalog({ businessId: plumber.id });
    expect(await rows(db, sql`select id, is_active from products where source_ref is not null order by id`)).toEqual(before);
    bot.bot_products.push(tomatoes);
  });

  it("rejects a non-uuid business filter", async () => {
    await expect(syncBotCatalog({ businessId: "1 or 1=1" })).rejects.toThrow("uuid");
  });
});
