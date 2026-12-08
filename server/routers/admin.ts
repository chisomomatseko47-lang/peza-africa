import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { sql, type SQL } from "drizzle-orm";
import { router, protectedProcedure, invalidateProfileCache } from "../trpc.js";
import { schema } from "../../db/index.js";
import { dispatchNow } from "../lib/outbox.js";
import { SELLER_DECISIONS, SELLER_STATUSES, sellerDecisionAllowed, type SellerDecision } from "../lib/catalog.js";

/** Signed-in admins only. */
const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Admin account required" });
  return next();
});

type Db = { execute: (q: SQL) => Promise<unknown> };
async function rows<T>(db: Db, q: SQL): Promise<T[]> { return (await db.execute(q)) as unknown as T[]; }

const SALES = sql`('paid','processing','shipped','delivered')`;
const CANCELLABLE = ["pending", "paid", "processing"];
const ORDER_STATUSES = ["pending", "paid", "processing", "shipped", "delivered", "cancelled"] as const;
const page = { limit: z.number().int().min(1).max(200).default(50), offset: z.number().int().min(0).default(0) };
const like = (s: string) => `%${s.replace(/[%_\\]/g, "\\$&")}%`;

async function audit(db: { insert: typeof import("../../db/index.js").db.insert }, actorId: string, action: string, targetType: string, targetId: string, detail: Record<string, unknown> = {}) {
  await db.insert(schema.adminAuditLog).values({ actorId, action, targetType, targetId, detail });
}

export const adminRouter = router({
  overview: adminProcedure.query(async ({ ctx }) => {
    const [k] = await rows<Record<string, number>>(ctx.db, sql`
      select
        (select coalesce(sum(total),0)::float8 from orders where status in ${SALES}) as "gmv",
        (select coalesce(sum(total),0)::float8 from orders where status in ${SALES} and created_at >= now() - interval '30 days') as "gmv30",
        (select coalesce(sum(total),0)::float8 from orders where status in ${SALES} and created_at >= now() - interval '60 days' and created_at < now() - interval '30 days') as "gmvPrev30",
        (select count(*)::int from orders where created_at >= date_trunc('day', now())) as "ordersToday",
        (select count(*)::int from orders where status in ('pending','paid','processing')) as "openOrders",
        (select count(*)::int from orders where status = 'shipped') as "inTransit",
        (select count(*)::int from orders where status = 'delivered') as "delivered",
        (select count(*)::int from orders) as "ordersTotal",
        (select coalesce(avg(total),0)::float8 from orders where status in ${SALES}) as "avgOrder",
        (select count(*)::int from profiles) as "usersTotal",
        (select count(*)::int from profiles where created_at >= now() - interval '7 days') as "usersNew7",
        (select count(*)::int from profiles where seller_status = 'approved') as "sellersActive",
        (select count(*)::int from profiles where seller_status = 'pending') as "sellersPending",
        (select count(*)::int from profiles where role = 'rider') as "ridersActive",
        (select count(*)::int from rider_applications where status = 'pending') as "ridersPending",
        (select count(*)::int from rider_locations where is_online and updated_at > now() - interval '15 minutes') as "ridersOnline",
        (select count(*)::int from products) as "productsTotal",
        (select count(*)::int from products where not is_active) as "productsHidden",
        (select count(*)::int from products where stock <= 5) as "productsLow",
        (select count(*)::int from notification_outbox where status in ('failed','dead')) as "messagesFailed"`);
    const series = await rows<{ day: string; revenue: number; orders: number }>(ctx.db, sql`
      select to_char(d, 'YYYY-MM-DD') as "day", coalesce(sum(o.total),0)::float8 as "revenue", count(o.id)::int as "orders"
      from generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') d
      left join orders o on date_trunc('day', o.created_at) = d and o.status in ${SALES}
      group by d order by d`);
    const byStatus = await rows<{ status: string; n: number }>(ctx.db, sql`select status, count(*)::int as n from orders group by status`);
    const recent = await rows<{ id: number; orderNumber: string; total: number; status: string; createdAt: Date; buyer: string | null; channel: string }>(ctx.db, sql`
      select o.id, o.order_number as "orderNumber", o.total::float8 as "total", o.status, o.channel, o.created_at as "createdAt", coalesce(b.name, b.phone) as "buyer"
      from orders o left join profiles b on b.id = o.user_id order by o.created_at desc limit 6`);
    const topSellers = await rows<{ id: string; name: string; revenue: number; units: number }>(ctx.db, sql`
      select s.id, coalesce(nullif(s.business_name, ''), s.name, 'Seller') as "name", coalesce(sum(oi.total),0)::float8 as "revenue", coalesce(sum(oi.quantity),0)::int as "units"
      from order_items oi join products p on p.id = oi.product_id join profiles s on s.id = p.vendor_id join orders o on o.id = oi.order_id
      where o.status in ${SALES} group by s.id order by 3 desc limit 5`);
    return { kpis: k, series, byStatus, recent, topSellers };
  }),

  // ── Sellers ────────────────────────────────────────────────────────────────
  sellers: adminProcedure.input(z.object({ status: z.enum([...SELLER_STATUSES, "all"]).default("all"), search: z.string().trim().max(100).optional() })).query(async ({ ctx, input }) => {
    const status = input.status === "all" ? sql`` : sql`and p.seller_status = ${input.status}`;
    const search = input.search ? sql`and (p.name ilike ${like(input.search)} or p.business_name ilike ${like(input.search)} or p.phone ilike ${like(input.search)} or p.email ilike ${like(input.search)})` : sql``;
    return rows<{ id: string; name: string | null; email: string | null; phone: string | null; businessName: string | null; businessType: string | null; businessDescription: string | null; city: string | null; address: string | null; status: string; appliedAt: Date | null; reviewedAt: Date | null; reviewNote: string | null; createdAt: Date; products: number; liveProducts: number; sales: number; orders: number }>(ctx.db, sql`
      select p.id, p.name, p.email, p.phone, p.business_name as "businessName", p.business_type as "businessType", p.business_description as "businessDescription", p.city, p.address,
        p.seller_status as "status", p.seller_applied_at as "appliedAt", p.seller_reviewed_at as "reviewedAt", p.seller_review_note as "reviewNote", p.created_at as "createdAt",
        (select count(*)::int from products pr where pr.vendor_id = p.id) as "products",
        (select count(*)::int from products pr where pr.vendor_id = p.id and pr.is_active) as "liveProducts",
        (select coalesce(sum(oi.total),0)::float8 from order_items oi join products pr on pr.id = oi.product_id join orders o on o.id = oi.order_id where pr.vendor_id = p.id and o.status in ${SALES}) as "sales",
        (select count(distinct oi.order_id)::int from order_items oi join products pr on pr.id = oi.product_id where pr.vendor_id = p.id) as "orders"
      from profiles p where p.seller_status is not null ${status} ${search}
      order by case p.seller_status when 'pending' then 0 when 'suspended' then 1 else 2 end, coalesce(p.seller_applied_at, p.created_at) desc limit 200`);
  }),
  reviewSeller: adminProcedure.input(z.object({ userId: z.string().uuid(), decision: z.enum(Object.keys(SELLER_DECISIONS) as [SellerDecision, ...SellerDecision[]]), note: z.string().trim().max(500).optional() })).mutation(async ({ ctx, input }) => {
    const rule = SELLER_DECISIONS[input.decision];
    return ctx.db.transaction(async (tx) => {
      const [seller] = await rows<{ status: string | null; role: string }>(tx, sql`select seller_status as "status", role from profiles where id = ${input.userId} for update`);
      if (!seller) throw new TRPCError({ code: "NOT_FOUND", message: "Seller not found" });
      if (!sellerDecisionAllowed(input.decision, seller.status)) throw new TRPCError({ code: "CONFLICT", message: `Can't ${input.decision} a seller who is ${seller.status ?? "not a seller"}` });
      const role = rule.to === "approved" && seller.role === "customer" ? "vendor" : seller.role;
      await tx.execute(sql`update profiles set seller_status = ${rule.to}, seller_reviewed_at = now(), seller_reviewed_by = ${ctx.user.id}, seller_review_note = ${input.note || null}, role = ${role} where id = ${input.userId}`);
      const notice = {
        approve: ["Seller account approved", "Welcome to PEZA! Your seller account is approved. Your products are now visible to shoppers."],
        reinstate: ["Seller account reinstated", "Your PEZA seller account is active again. Your products are visible to shoppers."],
        reject: ["Seller application update", `Your PEZA seller application was not approved.${input.note ? ` ${input.note}` : ""}`],
        suspend: ["Seller account suspended", `Your PEZA seller account is suspended and your products are hidden.${input.note ? ` ${input.note}` : ""} Contact PEZA support.`],
      }[input.decision];
      await tx.insert(schema.notifications).values({ userId: input.userId, type: "seller", title: notice[0], message: notice[1] });
      await audit(tx, ctx.user.id, `seller.${input.decision}`, "profile", input.userId, { from: seller.status, to: rule.to, note: input.note || null });
      invalidateProfileCache(input.userId);
      return { status: rule.to };
    });
  }),

  // ── Riders ─────────────────────────────────────────────────────────────────
  riders: adminProcedure.input(z.object({ status: z.enum(["pending", "approved", "rejected", "all"]).default("all"), search: z.string().trim().max(100).optional() })).query(async ({ ctx, input }) => {
    const status = input.status === "all" ? sql`` : sql`and ra.status = ${input.status}`;
    const search = input.search ? sql`and (p.name ilike ${like(input.search)} or p.phone ilike ${like(input.search)} or p.email ilike ${like(input.search)} or ra.vehicle_registration ilike ${like(input.search)})` : sql``;
    return rows<{ applicationId: number; userId: string; status: string; vehicleType: string; vehicleRegistration: string | null; serviceArea: string | null; notes: string | null; reviewNote: string | null; reviewedAt: Date | null; createdAt: Date; name: string | null; email: string | null; phone: string | null; role: string; online: boolean | null; lastSeen: Date | null; deliveries: number; active: number; earnings: number }>(ctx.db, sql`
      select ra.id::int as "applicationId", ra.user_id as "userId", ra.status, ra.vehicle_type as "vehicleType", ra.vehicle_registration as "vehicleRegistration", ra.service_area as "serviceArea", ra.notes, ra.review_note as "reviewNote", ra.reviewed_at as "reviewedAt", ra.created_at as "createdAt",
        p.name, p.email, p.phone, p.role, (rl.is_online and rl.updated_at > now() - interval '15 minutes') as "online", rl.updated_at as "lastSeen",
        (select count(*)::int from orders o where o.rider_id = ra.user_id and o.status = 'delivered') as "deliveries",
        (select count(*)::int from orders o where o.rider_id = ra.user_id and o.status = 'shipped') as "active",
        (select coalesce(sum(o.rider_earning),0)::float8 from orders o where o.rider_id = ra.user_id and o.status = 'delivered') as "earnings"
      from rider_applications ra join profiles p on p.id = ra.user_id left join rider_locations rl on rl.rider_id = ra.user_id
      where true ${status} ${search}
      order by case ra.status when 'pending' then 0 else 1 end, ra.created_at desc limit 200`);
  }),
  revokeRider: adminProcedure.input(z.object({ userId: z.string().uuid(), note: z.string().trim().min(3, "Give a reason").max(500) })).mutation(async ({ ctx, input }) => {
    return ctx.db.transaction(async (tx) => {
      const [p] = await rows<{ role: string }>(tx, sql`select role from profiles where id = ${input.userId} for update`);
      if (p?.role !== "rider") throw new TRPCError({ code: "CONFLICT", message: "This account is not an active rider" });
      const [busy] = await rows<{ n: number }>(tx, sql`select count(*)::int as n from orders where rider_id = ${input.userId} and status = 'shipped'`);
      if (busy.n > 0) throw new TRPCError({ code: "CONFLICT", message: `This rider is delivering ${busy.n} order(s) right now. Wait until they're delivered.` });
      await tx.execute(sql`update profiles set role = 'customer' where id = ${input.userId}`);
      await tx.execute(sql`update rider_applications set status = 'rejected', review_note = ${`Access removed: ${input.note}`}, reviewed_by = ${ctx.user.id}, reviewed_at = now(), updated_at = now() where user_id = ${input.userId}`);
      await tx.execute(sql`update rider_locations set is_online = false where rider_id = ${input.userId}`);
      await tx.insert(schema.notifications).values({ userId: input.userId, type: "rider", title: "Rider access removed", message: `Your PEZA rider access has been removed. ${input.note}` });
      await audit(tx, ctx.user.id, "rider.revoked", "profile", input.userId, { note: input.note });
      invalidateProfileCache(input.userId);
      return { success: true };
    });
  }),

  // ── Orders ─────────────────────────────────────────────────────────────────
  orders: adminProcedure.input(z.object({ status: z.enum([...ORDER_STATUSES, "all", "open"]).default("all"), search: z.string().trim().max(100).optional(), ...page })).query(async ({ ctx, input }) => {
    const status = input.status === "all" ? sql`` : input.status === "open" ? sql`and o.status in ('pending','paid','processing')` : sql`and o.status = ${input.status}`;
    const search = input.search ? sql`and (o.order_number ilike ${like(input.search)} or b.name ilike ${like(input.search)} or b.phone ilike ${like(input.search)} or o.delivery_phone ilike ${like(input.search)})` : sql``;
    const list = await rows<{ id: number; orderNumber: string; total: number; status: string; paymentMethod: string; paymentStatus: string; channel: string; createdAt: Date; deliveryAddress: string; buyer: string | null; buyerPhone: string | null; rider: string | null; items: number; packed: number; totalCount: number }>(ctx.db, sql`
      select o.id, o.order_number as "orderNumber", o.total::float8 as "total", o.status, o.payment_method as "paymentMethod", o.payment_status as "paymentStatus", o.channel, o.created_at as "createdAt", o.delivery_address as "deliveryAddress",
        coalesce(b.name, 'Customer') as "buyer", coalesce(b.phone, o.delivery_phone) as "buyerPhone", r.name as "rider",
        (select coalesce(sum(quantity),0)::int from order_items where order_id = o.id) as "items",
        (select count(*)::int from order_items where order_id = o.id and fulfillment_status <> 'pending') as "packed",
        count(*) over()::int as "totalCount"
      from orders o left join profiles b on b.id = o.user_id left join profiles r on r.id = o.rider_id
      where true ${status} ${search} order by o.created_at desc limit ${input.limit} offset ${input.offset}`);
    return { orders: list, total: list[0]?.totalCount ?? 0 };
  }),
  orderDetail: adminProcedure.input(z.object({ id: z.number().int() })).query(async ({ ctx, input }) => {
    const [order] = await rows<{ id: number; orderNumber: string; subtotal: number; shipping: number; total: number; status: string; paymentMethod: string; paymentStatus: string; paymentReference: string | null; channel: string; createdAt: Date; deliveryAddress: string; deliveryPhone: string; riderEarning: number; buyer: string | null; buyerPhone: string | null; buyerEmail: string | null; rider: string | null; riderPhone: string | null }>(ctx.db, sql`
      select o.id, o.order_number as "orderNumber", o.subtotal::float8 as "subtotal", o.shipping::float8 as "shipping", o.total::float8 as "total", o.status, o.payment_method as "paymentMethod", o.payment_status as "paymentStatus", o.payment_reference as "paymentReference", o.channel, o.created_at as "createdAt",
        o.delivery_address as "deliveryAddress", o.delivery_phone as "deliveryPhone", o.rider_earning::float8 as "riderEarning",
        b.name as "buyer", b.phone as "buyerPhone", b.email as "buyerEmail", r.name as "rider", r.phone as "riderPhone"
      from orders o left join profiles b on b.id = o.user_id left join profiles r on r.id = o.rider_id where o.id = ${input.id}`);
    if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
    const items = await rows<{ id: number; productId: number; productName: string; productImage: string | null; price: number; quantity: number; total: number; fulfillmentStatus: string; fulfillmentUpdatedAt: Date | null; seller: string; sellerPhone: string | null }>(ctx.db, sql`
      select oi.id, oi.product_id as "productId", oi.product_name as "productName", oi.product_image as "productImage", oi.price::float8 as "price", oi.quantity, oi.total::float8 as "total", oi.fulfillment_status as "fulfillmentStatus", oi.fulfillment_updated_at as "fulfillmentUpdatedAt",
        coalesce(nullif(s.business_name, ''), s.name, 'PEZA stock') as "seller", coalesce(p.whatsapp_number, s.phone) as "sellerPhone"
      from order_items oi left join products p on p.id = oi.product_id left join profiles s on s.id = p.vendor_id where oi.order_id = ${input.id} order by oi.id`);
    const messages = await rows<{ id: string; template: string; role: string; status: string; attempts: number; lastError: string | null; createdAt: Date; sentAt: Date | null }>(ctx.db, sql`
      select id, template_name as "template", recipient_role as "role", status, attempts, last_error as "lastError", created_at as "createdAt", sent_at as "sentAt" from notification_outbox where order_id = ${input.id} order by created_at`);
    const history = await rows<{ action: string; actor: string | null; detail: unknown; createdAt: Date }>(ctx.db, sql`
      select a.action, p.name as "actor", a.detail, a.created_at as "createdAt" from admin_audit_log a left join profiles p on p.id = a.actor_id where a.target_type = 'order' and a.target_id = ${String(input.id)} order by a.created_at`);
    return { order, items, messages, history };
  }),
  cancelOrder: adminProcedure.input(z.object({ id: z.number().int(), reason: z.string().trim().min(3, "Give a reason").max(300) })).mutation(async ({ ctx, input }) => {
    return ctx.db.transaction(async (tx) => {
      const [order] = await rows<{ id: number; userId: string; orderNumber: string; status: string; paymentStatus: string }>(tx, sql`select id, user_id as "userId", order_number as "orderNumber", status, payment_status as "paymentStatus" from orders where id = ${input.id} for update`);
      if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
      if (!CANCELLABLE.includes(order.status)) throw new TRPCError({ code: "CONFLICT", message: `A ${order.status} order can't be cancelled` });
      await tx.execute(sql`update orders set status = 'cancelled' where id = ${input.id}`);
      await tx.execute(sql`update products p set stock = p.stock + oi.quantity from order_items oi where oi.order_id = ${input.id} and oi.product_id = p.id and oi.fulfillment_status <> 'cancelled'`);
      await tx.execute(sql`update order_items set fulfillment_status = 'cancelled', fulfillment_updated_at = now() where order_id = ${input.id}`);
      await tx.insert(schema.notifications).values({ userId: order.userId, type: "order", title: "Order cancelled", message: `Order ${order.orderNumber} was cancelled by PEZA. ${input.reason}` });
      await audit(tx, ctx.user.id, "order.cancelled", "order", String(input.id), { reason: input.reason, from: order.status });
      return { success: true, refundNeeded: order.paymentStatus === "paid" };
    });
  }),

  // ── Products ───────────────────────────────────────────────────────────────
  products: adminProcedure.input(z.object({ filter: z.enum(["all", "live", "hidden", "low", "seller-blocked"]).default("all"), search: z.string().trim().max(100).optional(), ...page })).query(async ({ ctx, input }) => {
    const filter = { all: sql``, live: sql`and pr.is_active and (pr.vendor_id is null or s.seller_status = 'approved')`, hidden: sql`and not pr.is_active`, low: sql`and pr.stock <= 5`, "seller-blocked": sql`and pr.vendor_id is not null and coalesce(s.seller_status, '') <> 'approved'` }[input.filter];
    const search = input.search ? sql`and (pr.name ilike ${like(input.search)} or pr.vendor ilike ${like(input.search)} or s.business_name ilike ${like(input.search)})` : sql``;
    const list = await rows<{ id: number; name: string; image: string; price: number; comparePrice: number | null; stock: number; category: string | null; isActive: boolean; featured: boolean; isDeal: boolean; seller: string; sellerStatus: string | null; ownStock: boolean; createdAt: Date; sold: number; totalCount: number }>(ctx.db, sql`
      select pr.id, pr.name, pr.image, pr.price::float8 as "price", pr.compare_price::float8 as "comparePrice", pr.stock, pr.category_slug as "category", pr.is_active as "isActive", pr.featured, pr.is_deal as "isDeal",
        coalesce(nullif(s.business_name, ''), s.name, pr.vendor) as "seller", s.seller_status as "sellerStatus", pr.vendor_id is null as "ownStock", pr.created_at as "createdAt",
        (select coalesce(sum(oi.quantity),0)::int from order_items oi where oi.product_id = pr.id) as "sold",
        count(*) over()::int as "totalCount"
      from products pr left join profiles s on s.id = pr.vendor_id
      where true ${filter} ${search} order by pr.created_at desc, pr.id desc limit ${input.limit} offset ${input.offset}`);
    return { products: list, total: list[0]?.totalCount ?? 0 };
  }),
  updateProduct: adminProcedure.input(z.object({ id: z.number().int(), isActive: z.boolean().optional(), featured: z.boolean().optional(), isDeal: z.boolean().optional(), stock: z.number().int().min(0).max(100000).optional() })).mutation(async ({ ctx, input }) => {
    const { id, ...changes } = input;
    if (Object.keys(changes).length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Nothing to change" });
    const sets = [
      changes.isActive !== undefined ? sql`is_active = ${changes.isActive}` : null,
      changes.featured !== undefined ? sql`featured = ${changes.featured}` : null,
      changes.isDeal !== undefined ? sql`is_deal = ${changes.isDeal}` : null,
      changes.stock !== undefined ? sql`stock = ${changes.stock}` : null,
    ].filter((s): s is SQL => s !== null);
    const [updated] = await rows<{ id: number }>(ctx.db, sql`update products set ${sql.join(sets, sql`, `)} where id = ${id} returning id`);
    if (!updated) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found" });
    await audit(ctx.db, ctx.user.id, "product.updated", "product", String(id), changes);
    return { success: true };
  }),

  // ── People ─────────────────────────────────────────────────────────────────
  users: adminProcedure.input(z.object({ role: z.enum(["all", "customer", "vendor", "rider", "admin"]).default("all"), search: z.string().trim().max(100).optional(), ...page })).query(async ({ ctx, input }) => {
    const role = input.role === "all" ? sql`` : sql`and p.role = ${input.role}`;
    const search = input.search ? sql`and (p.name ilike ${like(input.search)} or p.phone ilike ${like(input.search)} or p.email ilike ${like(input.search)})` : sql``;
    const list = await rows<{ id: string; name: string | null; email: string | null; phone: string | null; city: string | null; role: string; sellerStatus: string | null; createdAt: Date; orders: number; spent: number; totalCount: number }>(ctx.db, sql`
      select p.id, p.name, p.email, p.phone, p.city, p.role, p.seller_status as "sellerStatus", p.created_at as "createdAt",
        (select count(*)::int from orders o where o.user_id = p.id) as "orders",
        (select coalesce(sum(o.total),0)::float8 from orders o where o.user_id = p.id and o.status in ${SALES}) as "spent",
        count(*) over()::int as "totalCount"
      from profiles p where true ${role} ${search} order by p.created_at desc limit ${input.limit} offset ${input.offset}`);
    return { users: list, total: list[0]?.totalCount ?? 0 };
  }),
  setAdmin: adminProcedure.input(z.object({ userId: z.string().uuid(), admin: z.boolean() })).mutation(async ({ ctx, input }) => {
    if (input.userId === ctx.user.id && !input.admin) throw new TRPCError({ code: "BAD_REQUEST", message: "You can't remove your own admin access" });
    const [p] = await rows<{ role: string; sellerStatus: string | null }>(ctx.db, sql`select role, seller_status as "sellerStatus" from profiles where id = ${input.userId}`);
    if (!p) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
    if (input.admin && p.role === "rider") throw new TRPCError({ code: "CONFLICT", message: "Remove rider access first: an account is either a rider or an admin" });
    const role = input.admin ? "admin" : p.sellerStatus === "approved" ? "vendor" : "customer";
    await ctx.db.execute(sql`update profiles set role = ${role} where id = ${input.userId}`);
    await audit(ctx.db, ctx.user.id, input.admin ? "user.admin.granted" : "user.admin.removed", "profile", input.userId, { from: p.role, to: role });
    invalidateProfileCache(input.userId);
    return { role };
  }),

  // ── WhatsApp messages ──────────────────────────────────────────────────────
  messages: adminProcedure.input(z.object({ status: z.enum(["problems", "pending", "sent", "all"]).default("problems"), ...page })).query(async ({ ctx, input }) => {
    const status = { problems: sql`and m.status in ('failed','dead')`, pending: sql`and m.status = 'pending'`, sent: sql`and m.status = 'sent'`, all: sql`` }[input.status];
    const list = await rows<{ id: string; orderId: number | null; orderNumber: string | null; role: string; phone: string | null; template: string; status: string; attempts: number; maxAttempts: number; lastError: string | null; nextAttemptAt: Date; createdAt: Date; sentAt: Date | null; totalCount: number }>(ctx.db, sql`
      select m.id, m.order_id as "orderId", o.order_number as "orderNumber", m.recipient_role as "role", m.recipient_phone as "phone", m.template_name as "template", m.status, m.attempts, m.max_attempts as "maxAttempts", m.last_error as "lastError", m.next_attempt_at as "nextAttemptAt", m.created_at as "createdAt", m.sent_at as "sentAt",
        count(*) over()::int as "totalCount"
      from notification_outbox m left join orders o on o.id = m.order_id where true ${status} order by m.created_at desc limit ${input.limit} offset ${input.offset}`);
    return { messages: list, total: list[0]?.totalCount ?? 0 };
  }),
  retryMessages: adminProcedure.input(z.object({ ids: z.array(z.string().uuid()).min(1).max(200) })).mutation(async ({ ctx, input }) => {
    const done = await rows<{ id: string }>(ctx.db, sql`update notification_outbox set status = 'pending', attempts = 0, next_attempt_at = now(), last_error = null, locked_at = null, updated_at = now() where id in ${sql`(${sql.join(input.ids.map((id) => sql`${id}::uuid`), sql`, `)})`} and status in ('failed','dead') returning id`);
    await audit(ctx.db, ctx.user.id, "messages.retried", "notification_outbox", String(done.length), { ids: done.map((d) => d.id) });
    await dispatchNow();
    return { retried: done.length };
  }),

  // ── Activity ───────────────────────────────────────────────────────────────
  activity: adminProcedure.input(z.object({ ...page })).query(async ({ ctx, input }) => {
    return rows<{ id: number; action: string; targetType: string; targetId: string; detail: unknown; createdAt: Date; actor: string | null; actorRole: string | null }>(ctx.db, sql`
      select a.id, a.action, a.target_type as "targetType", a.target_id as "targetId", a.detail, a.created_at as "createdAt", coalesce(nullif(p.name, ''), p.email, p.phone) as "actor", p.role as "actorRole"
      from admin_audit_log a left join profiles p on p.id = a.actor_id order by a.created_at desc limit ${input.limit} offset ${input.offset}`);
  }),

  /** Counts for the sidebar badges. */
  badges: adminProcedure.query(async ({ ctx }) => {
    const [b] = await rows<{ sellers: number; riders: number; orders: number; messages: number; stories: number }>(ctx.db, sql`
      select (select count(*)::int from profiles where seller_status = 'pending') as "sellers",
        (select count(*)::int from rider_applications where status = 'pending') as "riders",
        (select count(*)::int from orders where status in ('pending','paid','processing')) as "orders",
        (select count(*)::int from notification_outbox where status in ('failed','dead')) as "messages",
        (select count(*)::int from stories where status = 'pending') as "stories"`);
    return b;
  }),
});
