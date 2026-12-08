import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { schema, type db as appDb } from "../../db/index.js";
import { and, eq, sql, inArray } from "drizzle-orm";
import { visibleProduct } from "./catalog.js";
import { mulCents, sumCents, fromCents } from "./money.js";
import { normalizeZambianPhone } from "./phone.js";
import { buildOrderNotifications, enqueue, type LineForNotice } from "./outbox.js";
import { PAYMENT_METHODS, isPaymentMethodEnabled, COD_EXPLAINER, SHIPPING_FEE_K } from "../../shared/payments.js";

export const orderItemInput = z.object({ productId: z.number().int().positive(), quantity: z.number().int().positive().max(1000) });
export const createOrderInput = z.object({
  paymentMethod: z.enum(PAYMENT_METHODS.map((m) => m.id) as [string, ...string[]]),
  deliveryAddress: z.string().trim().min(5, "Enter a delivery address").max(500),
  deliveryPhone: z.string().trim().min(6, "Enter a contact phone number").max(30),
  deliveryLat: z.number().min(-90).max(90).optional(),
  deliveryLng: z.number().min(-180).max(180).optional(),
  items: z.array(orderItemInput).min(1).max(50),
});
export type CreateOrderInput = z.infer<typeof createOrderInput>;

export const SHIPPING_FEE_CENTS = SHIPPING_FEE_K * 100;

function generateOrderNumber(): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `ORD-${Date.now().toString(36).toUpperCase()}${rand}`;
}

/** Throws a 400 for any payment method that is not live at launch. */
export function assertPaymentMethodEnabled(method: string): void {
  if (!isPaymentMethodEnabled(method)) {
    const label = PAYMENT_METHODS.find((m) => m.id === method)?.label ?? method;
    throw new TRPCError({ code: "BAD_REQUEST", message: `${label} is coming soon. Please choose Cash on Delivery for now.` });
  }
}

type Db = typeof appDb;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type ProductRow = typeof schema.products.$inferSelect;

export interface PlaceOrderCtx {
  db: Db;
  user: { id: string; role: string };
}

/**
 * Create an order. Used by BOTH the web checkout (tRPC) and the WhatsApp bot,
 * so there is exactly one place that prices, validates and writes orders.
 * - Totals are recomputed from products.price. Client values are ignored.
 * - Stock is locked and decremented in the same transaction.
 * - Notification rows are written to the outbox in the same transaction.
 */
export async function placeOrder(
  ctx: PlaceOrderCtx,
  input: CreateOrderInput,
  opts: { channel: "web" | "whatsapp"; waPhone?: string } = { channel: "web" },
) {
  assertPaymentMethodEnabled(input.paymentMethod);
  const deliveryPhone = normalizeZambianPhone(input.deliveryPhone);
  if (!deliveryPhone) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a valid phone number, e.g. 0977 123 456" });
  const opsPhone = normalizeZambianPhone(process.env.PEZA_OPS_WHATSAPP);

  return ctx.db.transaction(async (tx: Tx) => {
    const quantities = new Map<number, number>();
    for (const item of input.items) quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
    const productIds = [...quantities.keys()];

    const products: ProductRow[] = await tx.select().from(schema.products).where(and(inArray(schema.products.id, productIds), visibleProduct)).for("update");
    const productById = new Map<number, ProductRow>(products.map((p) => [p.id, p]));

    for (const [productId, quantity] of quantities) {
      const product = productById.get(productId);
      if (!product) throw new TRPCError({ code: "NOT_FOUND", message: `Product ${productId} is no longer available` });
      if (product.stock < quantity) throw new TRPCError({ code: "BAD_REQUEST", message: `Only ${product.stock} left of "${product.name}" — reduce the quantity` });
    }

    const lineItems = [...quantities].map(([productId, quantity]) => {
      const product = productById.get(productId)!;
      const totalCentsForLine = mulCents(product.price, quantity);
      return { productId: product.id, productName: product.name, productImage: product.image, price: product.price, quantity, totalCents: totalCentsForLine, total: fromCents(totalCentsForLine) };
    });
    const subtotalCents = sumCents(lineItems.map((li) => li.totalCents));
    const shippingCents = subtotalCents > 0 ? SHIPPING_FEE_CENTS : 0;
    const totalCents = subtotalCents + shippingCents;

    const orderNumber = generateOrderNumber();
    const [order] = await tx.insert(schema.orders).values({
      userId: ctx.user.id, orderNumber, subtotal: fromCents(subtotalCents), shipping: fromCents(shippingCents), discount: "0", total: fromCents(totalCents),
      paymentMethod: input.paymentMethod, paymentReference: null,
      deliveryAddress: input.deliveryAddress, deliveryPhone,
      deliveryLat: input.deliveryLat?.toString(), deliveryLng: input.deliveryLng?.toString(),
      // COD: nothing to wait for, the order is confirmed. Cash is collected on delivery.
      status: "processing", paymentStatus: "pending", channel: opts.channel, waPhone: opts.waPhone ?? null,
    }).returning();

    await tx.insert(schema.orderItems).values(lineItems.map((li) => ({ orderId: order.id, productId: li.productId, productName: li.productName, productImage: li.productImage, price: li.price, quantity: li.quantity, total: li.total })));
    for (const [productId, quantity] of quantities) {
      await tx.update(schema.products).set({ stock: sql`${schema.products.stock} - ${quantity}` }).where(eq(schema.products.id, productId));
    }

    await tx.insert(schema.notifications).values({ userId: ctx.user.id, type: "order", title: "Order placed", message: `Your order ${orderNumber} is confirmed. ${COD_EXPLAINER}` });

    // Resolve who to tell: vendor profile phone, then product WhatsApp number, else ops.
    const vendorIds = [...new Set(products.map((p) => p.vendorId).filter((v): v is string => Boolean(v)))];
    const vendorProfiles = vendorIds.length
      ? await tx.select({ id: schema.profiles.id, phone: schema.profiles.phone }).from(schema.profiles).where(inArray(schema.profiles.id, vendorIds))
      : [];
    const vendorPhoneById = new Map<string, string | null>(vendorProfiles.map((v) => [v.id, v.phone]));
    const lines: LineForNotice[] = lineItems.map((li) => {
      const p = productById.get(li.productId)!;
      const vendorPhone = normalizeZambianPhone((p.vendorId && vendorPhoneById.get(p.vendorId)) || p.whatsappNumber);
      return { productName: li.productName, quantity: li.quantity, total: li.total, vendorPhone };
    });
    await enqueue(tx, buildOrderNotifications({
      order: { id: order.id, orderNumber, total: order.total, deliveryAddress: order.deliveryAddress, deliveryPhone },
      lines, buyerPhone: deliveryPhone, opsPhone, notifyBuyer: opts.channel === "web",
    }));
    return order;
  });
}

/** Retry wrapper for the (rare) order-number collision. */
export async function placeOrderWithRetry(ctx: PlaceOrderCtx, input: CreateOrderInput, opts: { channel: "web" | "whatsapp"; waPhone?: string }) {
  const MAX_ATTEMPTS = 3;
  let lastError: unknown;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      return await placeOrder(ctx, input, opts);
    } catch (err: unknown) {
      const e = err as { code?: string; message?: string } | null;
      const isUniqueViolation = e?.code === "23505" || /order_number/i.test(String(e?.message ?? ""));
      if (!isUniqueViolation) throw err;
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Could not place order" });
}

