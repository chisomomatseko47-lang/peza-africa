import { z } from "zod";
import { desc, eq, inArray, and, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure, invalidateProfileCache } from "../trpc.js";
import { schema } from "../../db/index.js";
import { enqueue, dispatchNow } from "../lib/outbox.js";
import { normalizeZambianPhone } from "../lib/phone.js";
import { VENDOR_ACTIONS, isMultiSellerOrder, canApply, targetStatus, refusalReason, rollupOrderStatus, vendorShareStatus, buyerStatusNotice } from "../lib/fulfilment.js";

const productInput = z.object({ name: z.string().min(1, "Product name is required"), description: z.string().optional(), price: z.number().positive("Price must be greater than 0"), comparePrice: z.number().positive().optional(), image: z.string().url("Image must be a valid URL"), categorySlug: z.string().min(1, "Category is required"), whatsappNumber: z.string().optional(), laybyMonths: z.number().int().positive().optional(), stock: z.number().int().min(0).default(10) });
const SALES_STATUSES = ["paid", "processing", "shipped", "delivered"] as const;
const COD = "CASH_ON_DELIVERY";
const ORDER_FILTERS = ["open", "pending", "packed", "shipped", "delivered", "all"] as const;

const sellerApplicationInput = z.object({
  businessName: z.string().trim().min(2, "Business name is required").max(160),
  businessType: z.string().trim().min(2, "Tell us what you sell").max(100),
  businessDescription: z.string().trim().max(1000).optional(),
  phone: z.string().trim().min(9, "A WhatsApp number is required").max(40),
  city: z.string().trim().min(2, "City is required").max(100),
  address: z.string().trim().max(300).optional(),
});

/** Read fresh from the database: the profile on ctx can be cached for a short time. */
async function requireApprovedSeller(ctx: { db: typeof import("../../db/index.js").db; user: { id: string } }) {
  const [me] = await ctx.db.select({ sellerStatus: schema.profiles.sellerStatus }).from(schema.profiles).where(eq(schema.profiles.id, ctx.user.id)).limit(1);
  if (me?.sellerStatus === "approved") return;
  const message = me?.sellerStatus === "pending" ? "Your seller application is still being reviewed by PEZA."
    : me?.sellerStatus === "suspended" ? "Your seller account is suspended. Contact PEZA support."
    : "Apply to sell on PEZA first. Your listings go live once PEZA approves you.";
  throw new TRPCError({ code: "FORBIDDEN", message });
}

export const vendorRouter = router({
  /** Where this account stands as a seller. */
  sellerStatus: protectedProcedure.query(async ({ ctx }) => {
    const [me] = await ctx.db.select({ status: schema.profiles.sellerStatus, appliedAt: schema.profiles.sellerAppliedAt, reviewNote: schema.profiles.sellerReviewNote, businessName: schema.profiles.businessName, businessType: schema.profiles.businessType, businessDescription: schema.profiles.businessDescription, phone: schema.profiles.phone, city: schema.profiles.city, address: schema.profiles.address }).from(schema.profiles).where(eq(schema.profiles.id, ctx.user.id)).limit(1);
    return { ...me, status: (me?.status ?? "none") as "none" | "pending" | "approved" | "rejected" | "suspended" };
  }),
  applyAsSeller: protectedProcedure.input(sellerApplicationInput).mutation(async ({ ctx, input }) => {
    const [me] = await ctx.db.select({ sellerStatus: schema.profiles.sellerStatus }).from(schema.profiles).where(eq(schema.profiles.id, ctx.user.id)).limit(1);
    if (me?.sellerStatus === "approved") return { status: "approved" as const };
    if (me?.sellerStatus === "suspended") throw new TRPCError({ code: "FORBIDDEN", message: "Your seller account is suspended. Contact PEZA support." });
    const phone = normalizeZambianPhone(input.phone);
    if (!phone) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a valid Zambian WhatsApp number" });
    await ctx.db.update(schema.profiles).set({ businessName: input.businessName, businessType: input.businessType, businessDescription: input.businessDescription ?? null, phone, city: input.city, address: input.address ?? null, sellerStatus: "pending", sellerAppliedAt: new Date(), sellerReviewedAt: null, sellerReviewedBy: null, sellerReviewNote: null }).where(eq(schema.profiles.id, ctx.user.id));
    invalidateProfileCache(ctx.user.id);
    return { status: "pending" as const };
  }),
  myProducts: protectedProcedure.query(({ ctx }) => ctx.db.select().from(schema.products).where(eq(schema.products.vendorId, ctx.user.id)).orderBy(desc(schema.products.createdAt))),
  addProduct: protectedProcedure.input(productInput).mutation(async ({ ctx, input }) => {
    await requireApprovedSeller(ctx);
    const [category] = await ctx.db.select().from(schema.categories).where(eq(schema.categories.slug, input.categorySlug)).limit(1);
    if (!category) throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown category" });
    const [created] = await ctx.db.insert(schema.products).values({ name: input.name, description: input.description ?? null, price: input.price.toString(), comparePrice: input.comparePrice?.toString() ?? null, image: input.image, categoryId: category.id, categorySlug: input.categorySlug, vendorId: ctx.user.id, vendor: ctx.user.name ?? "PEZA Seller", whatsappNumber: input.whatsappNumber ?? ctx.user.phone ?? null, laybyMonths: input.laybyMonths ?? null, stock: input.stock }).returning();
    await ctx.db.insert(schema.adminAuditLog).values({ actorId: ctx.user.id, action: "vendor.addProduct", targetType: "product", targetId: String(created.id), detail: { name: created.name, price: created.price, categorySlug: input.categorySlug } });
    return created;
  }),
  updateProduct: protectedProcedure.input(productInput.partial().extend({ id: z.number() })).mutation(async ({ ctx, input }) => {
    await requireApprovedSeller(ctx);
    const { id, ...rest } = input; const [existing] = await ctx.db.select().from(schema.products).where(eq(schema.products.id, id)).limit(1);
    if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found" });
    if (existing.vendorId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "You can only edit your own products" });
    let categoryId = existing.categoryId;
    if (rest.categorySlug) { const [category] = await ctx.db.select().from(schema.categories).where(eq(schema.categories.slug, rest.categorySlug)).limit(1); if (!category) throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown category" }); categoryId = category.id; }
    return (await ctx.db.update(schema.products).set({ ...(rest.name !== undefined && { name: rest.name }), ...(rest.description !== undefined && { description: rest.description }), ...(rest.price !== undefined && { price: rest.price.toString() }), ...(rest.comparePrice !== undefined && { comparePrice: rest.comparePrice.toString() }), ...(rest.image !== undefined && { image: rest.image }), ...(rest.categorySlug !== undefined && { categorySlug: rest.categorySlug, categoryId }), ...(rest.whatsappNumber !== undefined && { whatsappNumber: rest.whatsappNumber }), ...(rest.laybyMonths !== undefined && { laybyMonths: rest.laybyMonths }), ...(rest.stock !== undefined && { stock: rest.stock }) }).where(eq(schema.products.id, id)).returning())[0];
  }),
  deleteProduct: protectedProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
    const [existing] = await ctx.db.select().from(schema.products).where(eq(schema.products.id, input.id)).limit(1);
    if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found" });
    if (existing.vendorId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "You can only delete your own products" });
    await ctx.db.delete(schema.products).where(eq(schema.products.id, input.id)); return { success: true };
  }),
  salesSummary: protectedProcedure.query(async ({ ctx }) => {
    const myProducts = await ctx.db.select({ id: schema.products.id }).from(schema.products).where(eq(schema.products.vendorId, ctx.user.id)); const productIds = myProducts.map((p) => p.id);
    if (productIds.length === 0) return { totalRevenue: 0, unitsSold: 0, ordersCount: 0, productCount: 0 };
    const [summary] = await ctx.db.select({ totalRevenue: sql<string>`coalesce(sum(${schema.orderItems.total}), 0)`, unitsSold: sql<string>`coalesce(sum(${schema.orderItems.quantity}), 0)`, ordersCount: sql<string>`count(distinct ${schema.orderItems.orderId})` }).from(schema.orderItems).innerJoin(schema.orders, eq(schema.orders.id, schema.orderItems.orderId)).where(and(inArray(schema.orderItems.productId, productIds), inArray(schema.orders.status, SALES_STATUSES)));
    return { totalRevenue: Number(summary?.totalRevenue ?? 0), unitsSold: Number(summary?.unitsSold ?? 0), ordersCount: Number(summary?.ordersCount ?? 0), productCount: productIds.length };
  }),
  inventory: protectedProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db.select({ id: schema.products.id, name: schema.products.name, stock: schema.products.stock, price: schema.products.price, categorySlug: schema.products.categorySlug }).from(schema.products).where(eq(schema.products.vendorId, ctx.user.id)).orderBy(schema.products.stock);
    return { totalUnits: rows.reduce((sum, p) => sum + p.stock, 0), lowStock: rows.filter((p) => p.stock <= 5), products: rows };
  }),
  topProducts: protectedProcedure.query(async ({ ctx }) => {
    // Grouped by product name, not id, so duplicate listings of the same product count as one.
    const rows = await ctx.db.select({ productId: sql<number>`min(${schema.orderItems.productId})`, productName: sql<string>`min(${schema.orderItems.productName})`, unitsSold: sql<string>`coalesce(sum(${schema.orderItems.quantity}),0)`, revenue: sql<string>`coalesce(sum(${schema.orderItems.total}),0)` }).from(schema.orderItems).innerJoin(schema.products, eq(schema.products.id, schema.orderItems.productId)).innerJoin(schema.orders, eq(schema.orders.id, schema.orderItems.orderId)).where(and(eq(schema.products.vendorId, ctx.user.id), inArray(schema.orders.status, SALES_STATUSES))).groupBy(sql`lower(trim(${schema.orderItems.productName}))`).orderBy(desc(sql`sum(${schema.orderItems.total})`)).limit(5);
    return rows.map((p) => ({ ...p, productId: Number(p.productId), unitsSold: Number(p.unitsSold), revenue: Number(p.revenue) }));
  }),
  /** Orders containing this vendor's products, grouped per order, newest first. */
  orders: protectedProcedure.input(z.object({ filter: z.enum(ORDER_FILTERS).default("open") }).optional()).query(async ({ ctx, input }) => {
    const filter = input?.filter ?? "open";
    const rows = await ctx.db.select({
      itemId: schema.orderItems.id, productName: schema.orderItems.productName, productImage: schema.orderItems.productImage, quantity: schema.orderItems.quantity, total: schema.orderItems.total, fulfillmentStatus: schema.orderItems.fulfillmentStatus,
      orderId: schema.orders.id, orderNumber: schema.orders.orderNumber, orderStatus: schema.orders.status, orderTotal: schema.orders.total, shipping: schema.orders.shipping, paymentMethod: schema.orders.paymentMethod, paymentStatus: schema.orders.paymentStatus, deliveryAddress: schema.orders.deliveryAddress, deliveryPhone: schema.orders.deliveryPhone, riderId: schema.orders.riderId, createdAt: schema.orders.createdAt,
      buyerName: schema.profiles.name,
    }).from(schema.orderItems)
      .innerJoin(schema.products, eq(schema.products.id, schema.orderItems.productId))
      .innerJoin(schema.orders, eq(schema.orders.id, schema.orderItems.orderId))
      .leftJoin(schema.profiles, eq(schema.profiles.id, schema.orders.userId))
      .where(and(eq(schema.products.vendorId, ctx.user.id), inArray(schema.orders.status, ["pending", ...SALES_STATUSES])))
      .orderBy(desc(schema.orders.createdAt)).limit(500);

    // Which sellers are in each order decides who delivers (see isMultiSellerOrder).
    const orderIds = [...new Set(rows.map((r) => r.orderId))];
    const sellerRows = orderIds.length ? await ctx.db.select({ orderId: schema.orderItems.orderId, vendorId: schema.products.vendorId }).from(schema.orderItems).innerJoin(schema.products, eq(schema.products.id, schema.orderItems.productId)).where(inArray(schema.orderItems.orderId, orderIds)) : [];
    const sellersByOrder = new Map<number, (string | null)[]>();
    for (const r of sellerRows) sellersByOrder.set(r.orderId, [...(sellersByOrder.get(r.orderId) ?? []), r.vendorId]);

    type Row = (typeof rows)[number];
    const byOrder = new Map<number, Row[]>();
    for (const r of rows) byOrder.set(r.orderId, [...(byOrder.get(r.orderId) ?? []), r]);
    const orders = [...byOrder.values()].map((items) => {
      const o = items[0];
      const myStatus = vendorShareStatus(items.map((i) => i.fulfillmentStatus));
      const myTotal = items.reduce((sum, i) => sum + Number(i.total), 0);
      const isMultiSeller = isMultiSellerOrder(sellersByOrder.get(o.orderId) ?? []);
      return {
        orderId: o.orderId, orderNumber: o.orderNumber, orderStatus: o.orderStatus, paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus,
        isCashOnDelivery: o.paymentMethod === COD, deliveryAddress: o.deliveryAddress, deliveryPhone: o.deliveryPhone, buyerName: o.buyerName ?? "Customer",
        riderAssigned: !!o.riderId, createdAt: o.createdAt, myStatus, myTotal, isMultiSeller,
        // Single seller delivers and collects everything, delivery fee included. Otherwise the rider collects.
        deliveryFee: Number(o.shipping), collectAmount: isMultiSeller ? null : Number(o.orderTotal),
        items: items.map((i) => ({ id: i.itemId, productName: i.productName, productImage: i.productImage, quantity: i.quantity, total: Number(i.total), fulfillmentStatus: i.fulfillmentStatus })),
      };
    });
    const counts = { pending: 0, packed: 0, shipped: 0, delivered: 0 };
    for (const o of orders) if (o.myStatus in counts && o.orderStatus !== "pending") counts[o.myStatus as keyof typeof counts]++;
    const visible = orders.filter((o) => {
      if (filter === "all") return true;
      if (filter === "open") return o.orderStatus !== "pending" && (o.myStatus === "pending" || o.myStatus === "packed" || o.myStatus === "shipped");
      if (filter === "pending") return o.orderStatus === "pending" || o.myStatus === "pending";
      return o.myStatus === filter;
    }).slice(0, 100);
    return { orders: visible, counts };
  }),

  /** Move this vendor's items in one order forward: pack, ship (vendor delivers), or deliver. */
  updateFulfilment: protectedProcedure.input(z.object({ orderId: z.number(), action: z.enum(VENDOR_ACTIONS), cashCollected: z.boolean().optional() })).mutation(async ({ ctx, input }) => {
    const result = await ctx.db.transaction(async (tx) => {
      const [order] = await tx.select().from(schema.orders).where(eq(schema.orders.id, input.orderId)).for("update");
      if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
      const allItems = await tx.select({ id: schema.orderItems.id, fulfillmentStatus: schema.orderItems.fulfillmentStatus, vendorId: schema.products.vendorId, productName: schema.orderItems.productName })
        .from(schema.orderItems).innerJoin(schema.products, eq(schema.products.id, schema.orderItems.productId)).where(eq(schema.orderItems.orderId, order.id));
      const mine = allItems.filter((i) => i.vendorId === ctx.user.id);
      const isCashOnDelivery = order.paymentMethod === COD;
      const reason = refusalReason({ action: input.action, orderStatus: order.status, riderAssigned: !!order.riderId, isMultiSeller: isMultiSellerOrder(allItems.map((i) => i.vendorId)), isCashOnDelivery, cashCollected: !!input.cashCollected, myItemStatuses: mine.map((i) => i.fulfillmentStatus) });
      if (reason) throw new TRPCError({ code: mine.length ? "BAD_REQUEST" : "FORBIDDEN", message: reason });

      const moving = mine.filter((i) => canApply(input.action, i.fulfillmentStatus));
      const next = targetStatus(input.action);
      await tx.update(schema.orderItems).set({ fulfillmentStatus: next, fulfillmentUpdatedAt: new Date() }).where(inArray(schema.orderItems.id, moving.map((i) => i.id)));

      const movedIds = new Set(moving.map((i) => i.id));
      const statusesAfter = allItems.map((i) => (movedIds.has(i.id) ? next : i.fulfillmentStatus));
      const newOrderStatus = rollupOrderStatus(order.status, statusesAfter);
      if (newOrderStatus) {
        await tx.update(schema.orders).set({ status: newOrderStatus, ...(newOrderStatus === "delivered" && isCashOnDelivery ? { paymentStatus: "collected" } : {}) }).where(eq(schema.orders.id, order.id));
        await enqueue(tx, [buyerStatusNotice({ orderId: order.id, orderNumber: order.orderNumber, total: order.total, newStatus: newOrderStatus, buyerPhone: normalizeZambianPhone(order.deliveryPhone || order.waPhone), isCashOnDelivery })]);
      }

      const names = moving.map((i) => i.productName).join(", ");
      const buyerMessage = {
        pack: `${names} from order ${order.orderNumber} is packed and ready to go.`,
        ship: `${names} from order ${order.orderNumber} is on the way.`,
        deliver: `${names} from order ${order.orderNumber} has been delivered.`,
      }[input.action];
      await tx.insert(schema.notifications).values({ userId: order.userId, type: "order", title: { pack: "Order packed", ship: "On the way", deliver: "Delivered" }[input.action], message: buyerMessage });
      await tx.insert(schema.adminAuditLog).values({ actorId: ctx.user.id, action: `vendor.fulfilment.${input.action}`, targetType: "order", targetId: String(order.id), detail: { orderNumber: order.orderNumber, itemIds: moving.map((i) => i.id), cashCollected: input.cashCollected ?? null, orderStatus: newOrderStatus ?? order.status } });
      return { orderId: order.id, itemsUpdated: moving.length, itemStatus: next, orderStatus: newOrderStatus ?? order.status, notifyBuyer: !!newOrderStatus };
    });
    if (result.notifyBuyer) await dispatchNow();
    return result;
  }),
});
