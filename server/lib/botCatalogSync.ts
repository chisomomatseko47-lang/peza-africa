import { randomUUID } from "node:crypto";
import { eq, inArray, like } from "drizzle-orm";
import { boolean, integer, numeric, pgTable, serial, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { db, schema } from "../../db/index.js";
import { normalizeZambianPhone } from "./phone.js";
import { SITE } from "./seo.js";
import { slugify } from "../../shared/stories.js";

/**
 * One-way sync: sellers and products created through the old Infobip WhatsApp
 * bot (its own Supabase project) → this shop's catalog, so the bot can send
 * real https://shop.peza.africa/product/<id> links. Design: docs/BOT_CATALOG_SYNC.md.
 *
 * The bot side owns what the seller typed (name, price, photo, availability,
 * business name, category). The shop owns everything else: seller approval
 * (new bot sellers start approved; the shop can suspend them),
 * stock, featured/deal flags, ratings, slug. A shop row is tied to its source
 * row by `source_ref` = "wa-bot:<uuid>", so re-runs update instead of duplicating.
 */

export const SOURCE_PREFIX = "wa-bot:";
export const PLACEHOLDER_IMAGE = `${SITE}/images/product-photo-coming-soon.svg`;

/**
 * Bot category → shop category slug. `null` = listed with no category (it shows
 * on /shop and in search). Missing from the map = not listed on the shop at all.
 */
export const CATEGORY_MAP: Record<string, string | null> = {
  food: "groceries",
  fashion: "fashion",
  agriculture: "agro",
  hardware: "home",
  beauty: "beauty",
  retail: null,
  // services: not mapped on purpose — the shop checkout is for delivered goods.
};

// These columns are not in db/schema.ts on purpose: if the shop is deployed
// before migration 0022 runs, only this sync fails, not every product query.
const syncedProducts = pgTable("products", {
  id: serial("id").primaryKey(), sourceRef: text("source_ref"), sourceSyncedAt: timestamp("source_synced_at", { withTimezone: true }),
  name: text("name").notNull(), slug: text("slug"), description: text("description"), price: numeric("price").notNull(),
  image: text("image").notNull(), realPhoto: text("real_photo"), categoryId: integer("category_id"), categorySlug: text("category_slug"),
  vendorId: uuid("vendor_id"), vendor: text("vendor").notNull(), whatsappNumber: text("whatsapp_number"), isActive: boolean("is_active").notNull(),
});
const syncedProfiles = pgTable("profiles", {
  id: uuid("id").primaryKey(), sourceRef: text("source_ref"), phone: text("phone"), name: text("name"),
  businessName: text("business_name"), businessType: text("business_type"), address: text("address"), role: text("role").notNull(),
  sellerStatus: text("seller_status"), sellerAppliedAt: timestamp("seller_applied_at", { withTimezone: true }),
});

export interface BotBusiness { id: string; name: string; whatsapp_number: string; category: string | null; location: string | null; status: string }
export interface BotProduct {
  id: string; business_id: string; name: string; price: number | string; is_available: boolean;
  image_url?: string | null; description?: string | null; category?: string | null; shop_product_id?: number | null;
}

export interface ProductFields {
  name: string; description: string | null; price: string; image: string; realPhoto: string | null;
  categorySlug: string | null; categoryId: number | null; vendorId: string; vendor: string; whatsappNumber: string | null; isActive: true;
}
export type Classified = { kind: "list"; fields: ProductFields } | { kind: "unlist"; reason: string };

/** E.164 when valid, else "+digits", so a slightly odd number still reaches the seller. */
export function shopPhone(raw: string | null | undefined): string | null {
  const digits = String(raw ?? "").replace(/\D/g, "");
  return normalizeZambianPhone(raw) ?? (digits.length >= 9 ? `+${digits}` : null);
}

const isHttpUrl = (s: string | null | undefined): s is string => !!s && /^https?:\/\/\S+$/i.test(s.trim());

/** What the shop row should look like, or why it should not be listed. Pure. */
export function classifyProduct(p: BotProduct, biz: BotBusiness, vendorId: string, categoryIds: Map<string, number>): Classified {
  const botCategory = (p.category || biz.category || "").toLowerCase();
  if (!(botCategory in CATEGORY_MAP)) return { kind: "unlist", reason: `category:${botCategory || "none"}` };
  if (biz.status !== "active") return { kind: "unlist", reason: "business inactive" };
  if (!p.is_available) return { kind: "unlist", reason: "unavailable" };
  const name = String(p.name ?? "").trim().slice(0, 200);
  if (!name) return { kind: "unlist", reason: "no name" };
  const price = Number(p.price);
  // AgriMarket "best offer" listings are stored as price 0: the shop cannot sell those.
  if (!(price > 0) || !Number.isFinite(price)) return { kind: "unlist", reason: "no price" };
  const slug = CATEGORY_MAP[botCategory];
  const photo = isHttpUrl(p.image_url) ? p.image_url.trim() : null;
  return {
    kind: "list",
    fields: {
      name, description: p.description?.trim() || null, price: price.toFixed(2),
      image: photo ?? PLACEHOLDER_IMAGE, realPhoto: photo,
      categorySlug: slug, categoryId: slug ? categoryIds.get(slug) ?? null : null,
      vendorId, vendor: biz.name.trim() || "Peza seller", whatsappNumber: shopPhone(biz.whatsapp_number), isActive: true,
    },
  };
}

type ExistingProduct = typeof syncedProducts.$inferSelect;

/** True when the shop row already matches; avoids rewriting every row on every run. */
export function sameFields(row: Omit<ExistingProduct, "id" | "sourceRef" | "sourceSyncedAt" | "slug">, f: ProductFields): boolean {
  return row.name === f.name && (row.description ?? null) === f.description && Number(row.price) === Number(f.price)
    && row.image === f.image && (row.realPhoto ?? null) === f.realPhoto && (row.categorySlug ?? null) === f.categorySlug
    && (row.categoryId ?? null) === f.categoryId && row.vendorId === f.vendorId && row.vendor === f.vendor
    && (row.whatsappNumber ?? null) === f.whatsappNumber && row.isActive === true;
}

// ── Reading the bot's database (PostgREST, service role) ─────────────────────

interface Source { url: string; key: string }

function sourceFromEnv(): Source {
  const url = process.env.BOT_SUPABASE_URL?.replace(/\/+$/, ""), key = process.env.BOT_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("BOT_SUPABASE_URL / BOT_SUPABASE_SERVICE_ROLE_KEY are not configured");
  return { url, key };
}

async function rest(src: Source, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${src.url}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: src.key, authorization: `Bearer ${src.key}`, "content-type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(10_000),
  });
}

async function fetchAll<T>(src: Source, table: string, query: string): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await rest(src, `${table}?${query}&order=id&limit=1000&offset=${offset}`);
    if (!res.ok) throw new Error(`bot ${table} read failed: ${res.status}`);
    const page = (await res.json()) as T[];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

// ── The sync ─────────────────────────────────────────────────────────────────

export interface SyncOptions { businessId?: string; dryRun?: boolean; autoApprove?: boolean }
export interface SyncResult {
  dryRun: boolean; businesses: number; products: number;
  vendorsCreated: number; vendorsLinked: number; inserted: number; updated: number; deactivated: number; unchanged: number;
  skipped: Record<string, number>;
  writeBack: "ok" | "column missing" | "dry run"; writtenBack: number;
  /** bot_products.id → shop product id when the product page is publicly visible, else null. */
  links: Record<string, number | null>;
  errors: string[];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function syncBotCatalog(opts: SyncOptions = {}): Promise<SyncResult> {
  const dry = !!opts.dryRun;
  // Bot sellers go live without admin review (decided 2026-12-07); BOT_SELLERS_AUTO_APPROVE=0 queues them as pending instead.
  const autoApprove = opts.autoApprove ?? process.env.BOT_SELLERS_AUTO_APPROVE !== "0";
  if (opts.businessId && !UUID_RE.test(opts.businessId)) throw new Error("business must be a uuid");
  const src = sourceFromEnv();
  const result: SyncResult = {
    dryRun: dry, businesses: 0, products: 0, vendorsCreated: 0, vendorsLinked: 0, inserted: 0, updated: 0, deactivated: 0, unchanged: 0,
    skipped: {}, writeBack: dry ? "dry run" : "ok", writtenBack: 0, links: {}, errors: [],
  };
  const skip = (reason: string) => { result.skipped[reason] = (result.skipped[reason] ?? 0) + 1; };

  const only = opts.businessId;
  const businesses = await fetchAll<BotBusiness>(src, "businesses", `select=id,name,whatsapp_number,category,location,status${only ? `&id=eq.${only}` : ""}`);
  // select=* so optional columns (description, category, image_url, shop_product_id) come through when they exist.
  const products = await fetchAll<BotProduct>(src, "bot_products", `select=*${only ? `&business_id=eq.${only}` : ""}`);
  result.businesses = businesses.length;
  result.products = products.length;
  const bizById = new Map(businesses.map((b) => [b.id, b]));

  const categoryIds = new Map((await db.select({ id: schema.categories.id, slug: schema.categories.slug }).from(schema.categories)).map((c) => [c.slug, c.id]));

  // ── Vendors: one shop profile per bot business that has products ──
  const sellingIds = [...new Set(products.map((p) => p.business_id))].filter((id) => bizById.has(id));
  const refs = sellingIds.map((id) => SOURCE_PREFIX + id);
  const profilesByRef = new Map((refs.length ? await db.select().from(syncedProfiles).where(inArray(syncedProfiles.sourceRef, refs)) : []).map((p) => [p.sourceRef!, p]));
  const vendors = new Map<string, { id: string; sellerStatus: string | null }>();
  for (const bizId of sellingIds) {
    const biz = bizById.get(bizId)!;
    try {
      vendors.set(bizId, await ensureVendor(biz, profilesByRef.get(SOURCE_PREFIX + bizId), autoApprove, dry, result));
    } catch (e) {
      result.errors.push(`vendor ${bizId}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // ── Products ──
  const existing = await db.select().from(syncedProducts).where(like(syncedProducts.sourceRef, `${SOURCE_PREFIX}%`));
  const existingByRef = new Map(existing.map((r) => [r.sourceRef!, r]));
  const seen = new Set<string>();
  const shopIdByBotId = new Map<string, { id: number; visible: boolean }>();

  for (const p of products) {
    const ref = SOURCE_PREFIX + p.id;
    seen.add(ref);
    const biz = bizById.get(p.business_id), vendor = vendors.get(p.business_id);
    const row = existingByRef.get(ref);
    if (!biz || !vendor) { skip("no business"); continue; }
    const c = classifyProduct(p, biz, vendor.id, categoryIds);
    try {
      if (c.kind === "unlist") {
        skip(c.reason);
        if (row?.isActive) {
          if (!dry) await db.update(syncedProducts).set({ isActive: false, sourceSyncedAt: new Date() }).where(eq(syncedProducts.id, row.id));
          result.deactivated++;
        }
        if (row) shopIdByBotId.set(p.id, { id: row.id, visible: false });
        continue;
      }
      const visible = vendor.sellerStatus === "approved";
      if (!row) {
        if (dry) { result.inserted++; continue; }
        const [created] = await db.insert(syncedProducts)
          .values({ ...c.fields, sourceRef: ref, sourceSyncedAt: new Date(), slug: `${slugify(c.fields.name)}-${p.id.slice(0, 8)}` })
          .onConflictDoUpdate({ target: syncedProducts.sourceRef, set: { ...c.fields, sourceSyncedAt: new Date() } }) // a concurrent run got here first
          .returning({ id: syncedProducts.id });
        result.inserted++;
        shopIdByBotId.set(p.id, { id: created.id, visible });
      } else {
        if (sameFields(row, c.fields)) result.unchanged++;
        else {
          if (!dry) await db.update(syncedProducts).set({ ...c.fields, sourceSyncedAt: new Date() }).where(eq(syncedProducts.id, row.id));
          result.updated++;
        }
        shopIdByBotId.set(p.id, { id: row.id, visible });
      }
    } catch (e) {
      result.errors.push(`product ${p.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // Deleted on the bot side → hidden here (never deleted: orders reference products).
  const targetVendor = only ? vendors.get(only)?.id : undefined;
  for (const row of existing) {
    if (seen.has(row.sourceRef!) || !row.isActive) continue;
    if (only && row.vendorId !== targetVendor) continue;
    if (!dry) await db.update(syncedProducts).set({ isActive: false, sourceSyncedAt: new Date() }).where(eq(syncedProducts.id, row.id));
    result.deactivated++;
  }

  // ── Write the visible shop id back to bot_products.shop_product_id ──
  const hasColumn = products.length === 0 || "shop_product_id" in products[0];
  if (!hasColumn && !dry) result.writeBack = "column missing";
  for (const p of products) {
    const s = shopIdByBotId.get(p.id);
    const link = s?.visible ? s.id : null;
    result.links[p.id] = link;
    if (dry || !hasColumn || (p.shop_product_id ?? null) === link) continue;
    const res = await rest(src, `bot_products?id=eq.${p.id}`, { method: "PATCH", headers: { prefer: "return=minimal" }, body: JSON.stringify({ shop_product_id: link }) });
    if (res.ok) result.writtenBack++;
    else result.errors.push(`write-back ${p.id}: ${res.status}`);
  }

  return result;
}

/** Find or create the shop profile for a bot business. Seller approval stays the shop's call. */
async function ensureVendor(
  biz: BotBusiness, linked: typeof syncedProfiles.$inferSelect | undefined, autoApprove: boolean, dry: boolean, result: SyncResult,
): Promise<{ id: string; sellerStatus: string | null }> {
  if (linked) return { id: linked.id, sellerStatus: linked.sellerStatus };
  const ref = SOURCE_PREFIX + biz.id, phone = shopPhone(biz.whatsapp_number);
  const newStatus = autoApprove ? "approved" : "pending";

  // Same WhatsApp number already has a shop account (e.g. bought via the shop bot): adopt it.
  const [byPhone] = phone ? await db.select().from(syncedProfiles).where(eq(syncedProfiles.phone, phone)).limit(1) : [];
  if (byPhone) {
    const sellerStatus = byPhone.sellerStatus ?? newStatus;
    if (!dry) {
      await db.update(syncedProfiles).set({
        sourceRef: ref,
        businessName: byPhone.businessName ?? biz.name,
        ...(byPhone.sellerStatus === null && { sellerStatus, sellerAppliedAt: new Date(), ...(autoApprove && byPhone.role === "customer" && { role: "vendor" }) }),
      }).where(eq(syncedProfiles.id, byPhone.id));
    }
    result.vendorsLinked++;
    return { id: byPhone.id, sellerStatus };
  }

  const id = randomUUID();
  if (!dry) {
    await db.insert(syncedProfiles).values({
      id, sourceRef: ref, phone, name: biz.name, businessName: biz.name, businessType: biz.category, address: biz.location,
      role: autoApprove ? "vendor" : "customer", sellerStatus: newStatus, sellerAppliedAt: new Date(),
    });
  }
  result.vendorsCreated++;
  return { id, sellerStatus: newStatus };
}
