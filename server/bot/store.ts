import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { visibleProduct } from "../lib/catalog.js";
import { db, schema } from "../../db/index.js";
import { normalizeZambianPhone } from "../lib/phone.js";
import { placeOrderWithRetry } from "../lib/placeOrder.js";
import { dispatchNow } from "../lib/outbox.js";
import { DEFAULT_PAYMENT_METHOD } from "../../shared/payments.js";
import { emptySession, type BotStore, type Session } from "./engine.js";

/** Escape LIKE wildcards so user text is matched literally. */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function loadSession(phone: string): Promise<Session> {
  const [row] = await db.select().from(schema.waSessions).where(eq(schema.waSessions.phone, phone)).limit(1);
  if (!row) return emptySession(phone);
  return { phone, state: row.state as Session["state"], context: (row.context ?? {}) as Session["context"] };
}

export async function saveSession(s: Session, profileId?: string): Promise<void> {
  await db.insert(schema.waSessions)
    .values({ phone: s.phone, state: s.state, context: s.context, profileId: profileId ?? null, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.waSessions.phone, set: { state: s.state, context: s.context, updatedAt: new Date(), ...(profileId ? { profileId } : {}) } });
}

/** WhatsApp buyers get a phone-based profile so orders keep their owner. */
export async function ensureWhatsAppProfile(phone: string): Promise<string> {
  const [existing] = await db.select({ id: schema.profiles.id }).from(schema.profiles).where(eq(schema.profiles.phone, phone)).limit(1);
  if (existing) return existing.id;
  const [created] = await db.insert(schema.profiles).values({ id: randomUUID(), phone, name: "WhatsApp customer", role: "customer" }).returning({ id: schema.profiles.id });
  return created.id;
}

const productCols = { id: schema.products.id, name: schema.products.name, price: schema.products.price, stock: schema.products.stock };

export const dbStore: BotStore = {
  async listCategories() {
    const rows = await db.select({ slug: schema.categories.slug, name: schema.categories.name, parentId: schema.categories.parentId })
      .from(schema.categories).where(eq(schema.categories.isActive, true)).orderBy(schema.categories.sortOrder, schema.categories.name);
    const top = rows.filter((r) => r.parentId === null);
    return (top.length ? top : rows).map(({ slug, name }) => ({ slug, name }));
  },
  listProducts(categorySlug) {
    return db.select(productCols).from(schema.products).where(and(eq(schema.products.categorySlug, categorySlug), visibleProduct)).orderBy(desc(schema.products.featured), desc(schema.products.createdAt)).limit(30);
  },
  searchProducts(term) {
    const like = `%${escapeLike(term.slice(0, 60))}%`;
    return db.select(productCols).from(schema.products).where(and(or(ilike(schema.products.name, like), ilike(schema.products.description, like)), visibleProduct)).orderBy(desc(schema.products.featured)).limit(30);
  },
  async getProducts(ids) {
    if (!ids.length) return [];
    return db.select(productCols).from(schema.products).where(and(inArray(schema.products.id, ids), visibleProduct));
  },
  async recentOrders(phone) {
    const [profile] = await db.select({ id: schema.profiles.id }).from(schema.profiles).where(eq(schema.profiles.phone, phone)).limit(1);
    if (!profile) return [];
    return db.select({ orderNumber: schema.orders.orderNumber, status: schema.orders.status, total: schema.orders.total, createdAt: schema.orders.createdAt })
      .from(schema.orders).where(eq(schema.orders.userId, profile.id)).orderBy(desc(schema.orders.createdAt)).limit(3);
  },
  async placeOrder({ phone, cart, address, contactPhone }) {
    const userId = await ensureWhatsAppProfile(phone);
    const order = await placeOrderWithRetry(
      { db, user: { id: userId, role: "customer" } },
      { paymentMethod: DEFAULT_PAYMENT_METHOD, deliveryAddress: address, deliveryPhone: contactPhone, items: cart.map((c) => ({ productId: c.productId, quantity: c.qty })) },
      { channel: "whatsapp", waPhone: normalizeZambianPhone(phone) ?? phone },
    ).catch((e: unknown) => {
      // The bot shows this message to the buyer: never pass on raw database errors.
      if (e instanceof TRPCError && e.code !== "INTERNAL_SERVER_ERROR") throw e;
      console.error("[whatsapp] order failed:", e instanceof Error && e.cause instanceof Error ? e.cause.message : "unknown error");
      throw new Error("Something went wrong on our side.");
    });
    await dispatchNow(2500);
    return { orderNumber: order.orderNumber, total: order.total };
  },
};
