import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc.js";
import { schema } from "../../db/index.js";
import { eq, desc, inArray } from "drizzle-orm";
import { createOrderInput, placeOrderWithRetry } from "../lib/placeOrder.js";
import { dispatchNow } from "../lib/outbox.js";

function requireAdmin(role: string) { if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Admin account required" }); }

export const orderRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    const myOrders = await ctx.db.select().from(schema.orders).where(eq(schema.orders.userId, ctx.user.id)).orderBy(desc(schema.orders.createdAt));
    if (myOrders.length === 0) return [];
    const items = await ctx.db.select().from(schema.orderItems).where(inArray(schema.orderItems.orderId, myOrders.map((o) => o.id)));
    const itemsByOrder = new Map<number, typeof items>();
    for (const item of items) { const list = itemsByOrder.get(item.orderId) ?? []; list.push(item); itemsByOrder.set(item.orderId, list); }
    return myOrders.map((o) => ({ ...o, items: itemsByOrder.get(o.id) ?? [] }));
  }),

  create: protectedProcedure.input(createOrderInput).mutation(async ({ ctx, input }) => {
    const order = await placeOrderWithRetry(ctx, input, { channel: "web" });
    // Best effort: tell vendors/ops/buyer now. Failures stay queued for the retry cron.
    await dispatchNow();
    return order;
  }),

  confirmOrder: protectedProcedure.input(z.object({ orderId: z.number(), note: z.string().optional() })).mutation(async ({ ctx, input }) => {
    requireAdmin(ctx.user.role);
    const [order] = await ctx.db.select().from(schema.orders).where(eq(schema.orders.id, input.orderId));
    if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
    if (order.status !== "pending") throw new TRPCError({ code: "BAD_REQUEST", message: `Order is already "${order.status}", not pending` });
    const [updated] = await ctx.db.update(schema.orders).set({ status: "processing" }).where(eq(schema.orders.id, input.orderId)).returning();
    await ctx.db.insert(schema.adminAuditLog).values({ actorId: ctx.user.id, action: "order.confirmOrder", targetType: "order", targetId: String(order.id), detail: { orderNumber: order.orderNumber, note: input.note ?? null } });
    await ctx.db.insert(schema.notifications).values({ userId: order.userId, type: "order", title: "Payment confirmed", message: `Payment for order ${order.orderNumber} has been confirmed. It's ready for delivery.` });
    return updated;
  }),

  track: protectedProcedure.input(z.object({ orderId: z.number() })).query(async ({ ctx, input }) => {
    const [order] = await ctx.db.select().from(schema.orders).where(eq(schema.orders.id, input.orderId));
    if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
    const isOwner = order.userId === ctx.user.id; const isAssignedRider = order.riderId === ctx.user.id;
    if (!isOwner && !isAssignedRider && ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "You don't have access to this order" });
    let rider: { name: string | null; phone: string | null } | null = null;
    let location: { lat: string; lng: string; updatedAt: Date; isOnline: boolean } | null = null;
    if (order.riderId) {
      const [riderProfile] = await ctx.db.select({ name: schema.profiles.name, phone: schema.profiles.phone }).from(schema.profiles).where(eq(schema.profiles.id, order.riderId));
      rider = riderProfile ?? null;
      const [loc] = await ctx.db.select().from(schema.riderLocations).where(eq(schema.riderLocations.riderId, order.riderId));
      location = loc ?? null;
    }
    return { id: order.id, orderNumber: order.orderNumber, status: order.status, deliveryAddress: order.deliveryAddress, deliveryLat: order.deliveryLat, deliveryLng: order.deliveryLng, rider, location };
  }),
});