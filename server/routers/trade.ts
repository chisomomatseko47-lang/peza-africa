// PEZA Suppliers Hub: wholesale catalog, RFQs and quotes, deal room, trade
// orders with escrow milestones, and supplier verification.
//
// Who can do what:
// - Anyone can browse suppliers and the products of VERIFIED suppliers (tier 1+).
// - Any signed-in user can post RFQs, chat with suppliers and accept quotes (buyer side).
// - A signed-in user can own ONE supplier account; it must reach tier 1 before
//   its products are public and before it can quote.
// - PEZA admins review verification, confirm escrow funds and settle disputes.
// The money and state rules live in shared/trade.ts and are unit-tested there.
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { sql, type SQL } from "drizzle-orm";
import { router, publicProcedure, protectedProcedure } from "../trpc.js";
import { rows, one, likeEscape, type Db } from "../lib/sql.js";
import { limit } from "../lib/rateLimit.js";
import { uploadProductImage, uploadPrivateDoc, privateDocUrl, uploadDealMedia, dealMediaUrls } from "../lib/storage.js";
import { translateText, translationEnabled } from "../lib/translate.js";
import {
  TRADE_CATEGORY_KEYS, INCOTERM_KEYS, UNITS, REQUESTABLE_TIERS, VERIFICATION_TIERS, DEAL_LANGUAGE_KEYS, ORDER_STATUSES, ORDER_STATUS_LABEL,
  validateTiers, quoteTotals, planMilestones, canTransition, nextStatuses, settlementFor, tierRank, isTradeVisible, decimal, formatUsd,
  type TradeOrderStatus, type TradeActor, type MilestoneKind, type MilestoneStatus, type PriceTier, type VerificationTier,
} from "../../shared/trade.js";

// ── Helpers ──────────────────────────────────────────────────────────────────

const usd = z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter an amount like 12.50");
const optUsd = z.union([usd, z.literal("")]).optional().transform((v) => (v ? v : null));
const dim = z.number().positive().max(100_000).nullable().optional().transform((v) => v ?? null);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2027-01-31");
const page = { limit: z.number().int().min(1).max(60).default(24), offset: z.number().int().min(0).default(0) };

const adminOnly = (role: string) => { if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Admin account required" }); };
const adminProcedure = protectedProcedure.use(({ ctx, next }) => { adminOnly(ctx.user.role); return next(); });

/** Today's date in Zambia (YYYY-MM-DD), for quote validity. */
export const lusakaToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lusaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

const TIER_RANK = (col: string) => sql.raw(`(case ${col} when 'tier_3_audited' then 3 when 'tier_2_exporter' then 2 when 'tier_1_registered' then 1 else 0 end)`);
const VISIBLE_TIERS = sql.raw(`('tier_1_registered','tier_2_exporter','tier_3_audited')`);

type SupplierRow = { id: number; name: string; slug: string; tier: VerificationTier; status: string; ownerId: string | null };
async function mySupplier(db: Db, userId: string): Promise<SupplierRow | undefined> {
  return one<SupplierRow>(db, sql`select id, name, slug, verification_tier as tier, status, owner_id as "ownerId" from suppliers where owner_id = ${userId}`);
}
async function requireSupplier(db: Db, userId: string, opts: { verified?: boolean } = {}): Promise<SupplierRow> {
  const s = await mySupplier(db, userId);
  if (!s) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Create your supplier profile first" });
  if (s.status !== "active") throw new TRPCError({ code: "FORBIDDEN", message: "Your supplier account is suspended. Contact PEZA." });
  if (opts.verified && !isTradeVisible(s.tier)) throw new TRPCError({ code: "FORBIDDEN", message: "Your business must be verified (tier 1) before you can quote" });
  return s;
}

async function notify(db: Db, userId: string | null | undefined, title: string, message: string) {
  if (!userId) return;
  await db.execute(sql`insert into notifications (user_id, type, title, message) values (${userId}, 'trade', ${title}, ${message})`);
}
async function audit(db: Db, actorId: string, action: string, targetType: string, targetId: string | number, detail: Record<string, unknown> = {}) {
  await db.execute(sql`insert into admin_audit_log (actor_id, action, target_type, target_id, detail) values (${actorId}, ${action}, ${targetType}, ${String(targetId)}, ${JSON.stringify(detail)}::jsonb)`);
}
async function orderEvent(db: Db, e: { orderId: number; actorId: string | null; side: TradeActor | "system"; action: string; from?: string | null; to?: string | null; note?: string | null; detail?: Record<string, unknown> }) {
  await db.execute(sql`insert into trade_order_events (order_id, actor_id, actor_side, action, from_status, to_status, note, detail)
    values (${e.orderId}, ${e.actorId}, ${e.side}, ${e.action}, ${e.from ?? null}, ${e.to ?? null}, ${e.note ?? null}, ${JSON.stringify(e.detail ?? {})}::jsonb)`);
}

type ThreadAccess = { id: number; buyerId: string; supplierId: number; supplierOwnerId: string | null; side: "buyer" | "supplier"; tradeOrderId: number | null };
async function threadFor(db: Db, threadId: number, userId: string): Promise<ThreadAccess> {
  const t = await one<Omit<ThreadAccess, "side">>(db, sql`select t.id, t.buyer_id as "buyerId", t.supplier_id as "supplierId", s.owner_id as "supplierOwnerId", t.trade_order_id as "tradeOrderId"
    from deal_threads t join suppliers s on s.id = t.supplier_id where t.id = ${threadId}`);
  if (!t || (t.buyerId !== userId && t.supplierOwnerId !== userId)) throw new TRPCError({ code: "NOT_FOUND", message: "Conversation not found" });
  return { ...t, side: t.buyerId === userId ? "buyer" : "supplier" };
}

/** Get or create the thread for a buyer + supplier + context. */
async function ensureThread(db: Db, t: { buyerId: string; supplierId: number; contextKey: string; subject: string; productId?: number | null; rfqId?: number | null }): Promise<number> {
  const r = await one<{ id: number }>(db, sql`insert into deal_threads (buyer_id, supplier_id, context_key, subject, product_id, rfq_id)
    values (${t.buyerId}, ${t.supplierId}, ${t.contextKey}, ${t.subject}, ${t.productId ?? null}, ${t.rfqId ?? null})
    on conflict (buyer_id, supplier_id, context_key) do update set subject = deal_threads.subject returning id`);
  return r!.id;
}

async function postMessage(db: Db, m: { threadId: number; senderId: string | null; side: "buyer" | "supplier" | "system"; kind: string; body?: string; mediaPath?: string | null; mediaMime?: string | null; mediaSeconds?: number | null; quoteId?: number | null; language?: string | null }) {
  const preview = m.kind === "text" || m.kind === "system" ? (m.body ?? "").slice(0, 120) : { voice: "🎤 Voice note", image: "📷 Photo", video: "🎬 Video", quote: "💼 Quote" }[m.kind] ?? "";
  const r = await one<{ id: number; createdAt: Date }>(db, sql`insert into deal_messages (thread_id, sender_id, sender_side, kind, body, media_path, media_mime, media_seconds, quote_id, language)
    values (${m.threadId}, ${m.senderId}, ${m.side}, ${m.kind}, ${m.body ?? ""}, ${m.mediaPath ?? null}, ${m.mediaMime ?? null}, ${m.mediaSeconds ?? null}, ${m.quoteId ?? null}, ${m.language ?? null})
    returning id, created_at as "createdAt"`);
  const readCol = m.side === "buyer" ? sql`buyer_read_at = now(),` : m.side === "supplier" ? sql`supplier_read_at = now(),` : sql``;
  await db.execute(sql`update deal_threads set ${readCol} last_message_at = now(), last_message_preview = ${preview} where id = ${m.threadId}`);
  return r!;
}

type TierRow = { minQty: number; maxQty: number | null; unitPriceUsd: string };
async function tiersFor(db: Db, productId: number): Promise<TierRow[]> {
  return rows<TierRow>(db, sql`select min_qty as "minQty", max_qty as "maxQty", unit_price_usd::text as "unitPriceUsd" from supplier_price_tiers where product_id = ${productId} order by min_qty`);
}

// ── Inputs ───────────────────────────────────────────────────────────────────

const supplierInput = z.object({
  name: z.string().trim().min(2, "Enter your business name").max(120),
  businessType: z.enum(["manufacturer", "trading_company", "wholesaler", "exporter"]),
  country: z.string().trim().min(2).max(60),
  city: z.string().trim().min(2, "Enter your city").max(80),
  category: z.enum(TRADE_CATEGORY_KEYS),
  description: z.string().trim().max(2000).default(""),
  yearEstablished: z.number().int().min(1900).max(2100).nullable().optional(),
  exportMarkets: z.array(z.string().trim().min(2).max(60)).max(20).default([]),
  languages: z.array(z.enum(DEAL_LANGUAGE_KEYS)).min(1).max(7).default(["en"]),
  responseHours: z.number().int().min(1).max(168).nullable().optional(),
  image: z.string().url().startsWith("https://").nullable().optional(),
});

const tierInput = z.object({ minQty: z.number().int().min(1), maxQty: z.number().int().min(1).nullable(), unitPriceUsd: usd });
const productInput = z.object({
  id: z.number().int().optional(),
  title: z.string().trim().min(3, "Give the product a clear name").max(140),
  description: z.string().trim().max(4000).default(""),
  category: z.enum(TRADE_CATEGORY_KEYS),
  hsCode: z.string().trim().max(14).optional().transform((v) => (v ? v.replace(/[^0-9]/g, "") : null)).refine((v) => v === null || /^\d{4,10}$/.test(v), "HS code should be 4 to 10 digits"),
  images: z.array(z.string().url().startsWith("https://")).max(8).default([]),
  moq: z.number().int().min(1, "Minimum order must be at least 1").max(10_000_000),
  unit: z.enum(UNITS),
  unitWeightKg: dim, unitsPerCarton: z.number().int().min(1).max(100_000).nullable().optional().transform((v) => v ?? null),
  cartonLengthCm: dim, cartonWidthCm: dim, cartonHeightCm: dim, cartonWeightKg: dim,
  incoterms: z.array(z.enum(INCOTERM_KEYS)).min(1, "Pick at least one Incoterm"),
  originPort: z.string().trim().max(80).optional().transform((v) => v || null),
  leadTimeDaysMin: z.number().int().min(1).max(365).nullable().optional().transform((v) => v ?? null),
  leadTimeDaysMax: z.number().int().min(1).max(365).nullable().optional().transform((v) => v ?? null),
  sampleAvailable: z.boolean().default(false),
  samplePriceUsd: optUsd,
  status: z.enum(["draft", "active"]),
  tiers: z.array(tierInput).min(1).max(10),
});

const rfqInput = z.object({
  productId: z.number().int().optional(),
  supplierId: z.number().int().optional(),
  title: z.string().trim().min(5, "Say what you want to buy").max(140),
  details: z.string().trim().max(3000).default(""),
  category: z.enum(TRADE_CATEGORY_KEYS),
  quantity: z.number().int().min(1).max(10_000_000),
  unit: z.enum(UNITS),
  targetUnitPriceUsd: optUsd,
  incoterm: z.enum(INCOTERM_KEYS),
  destinationCity: z.string().trim().min(2).max(80).default("Lusaka"),
  neededBy: isoDate.optional(),
});

const quoteInput = z.object({
  rfqId: z.number().int(),
  unitPriceUsd: usd,
  quantity: z.number().int().min(1).max(10_000_000),
  incoterm: z.enum(INCOTERM_KEYS),
  freightUsd: usd.default("0"),
  insuranceUsd: usd.default("0"),
  leadTimeDays: z.number().int().min(1).max(365),
  validUntil: isoDate,
  depositPercent: z.number().int().min(10).max(100).default(30),
  notes: z.string().trim().max(2000).default(""),
});

// ── Router ───────────────────────────────────────────────────────────────────

export const tradeRouter = router({
  // ── Public catalog ────────────────────────────────────────────────────────
  products: publicProcedure.input(z.object({
    q: z.string().trim().max(100).optional(), category: z.enum(TRADE_CATEGORY_KEYS).optional(), country: z.string().trim().max(60).optional(),
    minTier: z.enum(REQUESTABLE_TIERS).optional(), supplierId: z.number().int().optional(), ...page,
  })).query(async ({ ctx, input }) => {
    const where: SQL[] = [sql`p.status = 'active'`, sql`s.status = 'active'`, sql`s.verification_tier in ${VISIBLE_TIERS}`];
    if (input.q) where.push(sql`(p.title ilike ${likeEscape(input.q)} or p.description ilike ${likeEscape(input.q)} or p.hs_code like ${input.q.replace(/\D/g, "") + "%"})`);
    if (input.category) where.push(sql`p.category = ${input.category}`);
    if (input.country) where.push(sql`s.country = ${input.country}`);
    if (input.minTier) where.push(sql`${TIER_RANK("s.verification_tier")} >= ${tierRank(input.minTier)}`);
    if (input.supplierId) where.push(sql`s.id = ${input.supplierId}`);
    const w = sql.join(where, sql` and `);
    const items = await rows<{ id: number; title: string; category: string; image: string | null; moq: number; unit: string; incoterms: string[]; leadTimeDaysMin: number | null; leadTimeDaysMax: number | null; sampleAvailable: boolean; fromPriceUsd: string | null; supplierId: number; supplierName: string; supplierSlug: string; country: string; city: string; tier: VerificationTier }>(ctx.db, sql`
      select p.id, p.title, p.category, p.images->>0 as image, p.moq, p.unit, p.incoterms, p.lead_time_days_min as "leadTimeDaysMin", p.lead_time_days_max as "leadTimeDaysMax", p.sample_available as "sampleAvailable",
        (select min(t.unit_price_usd)::text from supplier_price_tiers t where t.product_id = p.id) as "fromPriceUsd",
        s.id as "supplierId", s.name as "supplierName", s.slug as "supplierSlug", s.country, s.city, s.verification_tier as tier
      from supplier_products p join suppliers s on s.id = p.supplier_id
      where ${w} order by ${TIER_RANK("s.verification_tier")} desc, p.updated_at desc limit ${input.limit} offset ${input.offset}`);
    const total = await one<{ n: number }>(ctx.db, sql`select count(*)::int as n from supplier_products p join suppliers s on s.id = p.supplier_id where ${w}`);
    return { items, total: total?.n ?? 0 };
  }),

  product: publicProcedure.input(z.object({ id: z.number().int() })).query(async ({ ctx, input }) => {
    const p = await one<Record<string, unknown> & { supplierId: number; status: string; tier: VerificationTier; supplierStatus: string; ownerId: string | null }>(ctx.db, sql`
      select p.id, p.title, p.description, p.category, p.hs_code as "hsCode", p.images, p.moq, p.unit,
        p.unit_weight_kg::float8 as "unitWeightKg", p.units_per_carton as "unitsPerCarton", p.carton_length_cm::float8 as "cartonLengthCm", p.carton_width_cm::float8 as "cartonWidthCm",
        p.carton_height_cm::float8 as "cartonHeightCm", p.carton_weight_kg::float8 as "cartonWeightKg", p.incoterms, p.origin_port as "originPort",
        p.lead_time_days_min as "leadTimeDaysMin", p.lead_time_days_max as "leadTimeDaysMax", p.sample_available as "sampleAvailable", p.sample_price_usd::text as "samplePriceUsd", p.status,
        s.id as "supplierId", s.name as "supplierName", s.slug as "supplierSlug", s.country, s.city, s.verification_tier as tier, s.status as "supplierStatus", s.owner_id as "ownerId",
        s.business_type as "businessType", s.year_established as "yearEstablished", s.response_hours as "responseHours", s.languages
      from supplier_products p join suppliers s on s.id = p.supplier_id where p.id = ${input.id}`);
    if (!p) return null;
    const isOwner = !!ctx.user && p.ownerId === ctx.user.id;
    const isPublic = p.status === "active" && p.supplierStatus === "active" && isTradeVisible(p.tier);
    if (!isPublic && !isOwner && ctx.user?.role !== "admin") return null;
    const { ownerId: _o, ...rest } = p;
    void _o;
    return { ...rest, tiers: await tiersFor(ctx.db, input.id), isOwner, isPublic };
  }),

  suppliers: publicProcedure.input(z.object({ q: z.string().trim().max(100).optional(), category: z.string().trim().max(40).optional(), verifiedOnly: z.boolean().default(false), ...page })).query(async ({ ctx, input }) => {
    const where: SQL[] = [sql`s.status = 'active'`];
    if (input.q) where.push(sql`(s.name ilike ${likeEscape(input.q)} or s.description ilike ${likeEscape(input.q)} or s.city ilike ${likeEscape(input.q)})`);
    if (input.category) where.push(sql`s.category = ${input.category}`);
    if (input.verifiedOnly) where.push(sql`s.verification_tier in ${VISIBLE_TIERS}`);
    return rows<{ id: number; name: string; slug: string; image: string | null; city: string; country: string; category: string; description: string | null; tier: VerificationTier; businessType: string; reviewCount: number; rating: string; productCount: number; responseHours: number | null }>(ctx.db, sql`
      select s.id, s.name, s.slug, s.image, s.city, s.country, s.category, s.description, s.verification_tier as tier, s.business_type as "businessType", s.review_count as "reviewCount", s.rating::text as rating, s.response_hours as "responseHours",
        (select count(*)::int from supplier_products p where p.supplier_id = s.id and p.status = 'active') as "productCount"
      from suppliers s where ${sql.join(where, sql` and `)} order by ${TIER_RANK("s.verification_tier")} desc, "productCount" desc, s.name limit ${input.limit} offset ${input.offset}`);
  }),

  supplier: publicProcedure.input(z.object({ slug: z.string().trim().min(1).max(160) })).query(async ({ ctx, input }) => {
    const s = await one<{ id: number; tier: VerificationTier; status: string; ownerId: string | null } & Record<string, unknown>>(ctx.db, sql`
      select id, name, slug, image, city, country, category, description, verification_tier as tier, verified_at as "verifiedAt", business_type as "businessType", year_established as "yearEstablished",
        export_markets as "exportMarkets", languages, response_hours as "responseHours", review_count as "reviewCount", rating::text as rating, status, owner_id as "ownerId", created_at as "createdAt"
      from suppliers where slug = ${input.slug}`);
    if (!s || (s.status !== "active" && s.ownerId !== ctx.user?.id && ctx.user?.role !== "admin")) return null;
    const { ownerId, ...rest } = s;
    return { ...rest, canMessage: !!s.ownerId && isTradeVisible(s.tier) && ownerId !== ctx.user?.id, isOwner: !!ctx.user && ownerId === ctx.user.id };
  }),

  // ── Supplier account ──────────────────────────────────────────────────────
  mySupplier: protectedProcedure.query(async ({ ctx }) => {
    const s = await one<{ id: number; tier: string } & Record<string, unknown>>(ctx.db, sql`
      select id, name, slug, image, city, country, category, description, verification_tier as tier, business_type as "businessType", year_established as "yearEstablished",
        export_markets as "exportMarkets", languages, response_hours as "responseHours", status from suppliers where owner_id = ${ctx.user.id}`);
    if (!s) return null;
    const verifications = await rows(ctx.db, sql`select id, requested_tier as "requestedTier", status, review_note as "reviewNote", created_at as "createdAt", reviewed_at as "reviewedAt"
      from supplier_verifications where supplier_id = ${s.id} order by created_at desc limit 5`);
    const products = await rows(ctx.db, sql`select p.id, p.title, p.status, p.moq, p.unit, p.images->>0 as image, p.updated_at as "updatedAt",
        (select min(t.unit_price_usd)::text from supplier_price_tiers t where t.product_id = p.id) as "fromPriceUsd"
      from supplier_products p where p.supplier_id = ${s.id} and p.status <> 'archived' order by p.updated_at desc`);
    return { supplier: s, verifications, products };
  }),

  saveSupplier: protectedProcedure.input(supplierInput).mutation(async ({ ctx, input }) => {
    const existing = await mySupplier(ctx.db, ctx.user.id);
    const common = sql`name = ${input.name}, business_type = ${input.businessType}, country = ${input.country}, city = ${input.city}, category = ${input.category}, description = ${input.description},
      year_established = ${input.yearEstablished ?? null}, export_markets = ${JSON.stringify(input.exportMarkets)}::jsonb, languages = ${JSON.stringify(input.languages)}::jsonb,
      response_hours = ${input.responseHours ?? null}, image = ${input.image ?? null}, updated_at = now()`;
    if (existing) {
      // Renaming a verified business would carry the badge to a name PEZA never checked.
      if (existing.name !== input.name && isTradeVisible(existing.tier)) throw new TRPCError({ code: "BAD_REQUEST", message: "Your business is verified under its current name. Contact PEZA to change it." });
      await ctx.db.execute(sql`update suppliers set ${common} where id = ${existing.id}`);
      return { id: existing.id, slug: existing.slug };
    }
    await limit(ctx.db, `supplier-create:${ctx.user.id}`, 3, 86_400_000);
    const base = input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "supplier";
    const r = await one<{ id: number }>(ctx.db, sql`insert into suppliers (owner_id, name, slug, business_type, country, city, category, description, year_established, export_markets, languages, response_hours, image, verified, rating)
      values (${ctx.user.id}, ${input.name}, ${`${base}-${Date.now().toString(36)}`}, ${input.businessType}, ${input.country}, ${input.city}, ${input.category}, ${input.description},
        ${input.yearEstablished ?? null}, ${JSON.stringify(input.exportMarkets)}::jsonb, ${JSON.stringify(input.languages)}::jsonb, ${input.responseHours ?? null}, ${input.image ?? null}, false, 0) returning id`);
    const slug = `${base}-${r!.id}`;
    await ctx.db.execute(sql`update suppliers set slug = ${slug} where id = ${r!.id}`);
    return { id: r!.id, slug };
  }),

  submitVerification: protectedProcedure.input(z.object({
    requestedTier: z.enum(REQUESTABLE_TIERS),
    registrationNumber: z.string().trim().min(3, "Enter your registration number").max(80),
    taxNumber: z.string().trim().max(80).optional(),
    exportLicenceNumber: z.string().trim().max(80).optional(),
    auditReportRef: z.string().trim().max(200).optional(),
    contactName: z.string().trim().min(2).max(100),
    contactRole: z.string().trim().min(2).max(100),
    contactPhone: z.string().trim().min(6).max(30),
    documents: z.array(z.string()).min(1, "Attach at least one document").max(4),
  })).mutation(async ({ ctx, input }) => {
    const s = await requireSupplier(ctx.db, ctx.user.id);
    if (tierRank(input.requestedTier) <= tierRank(s.tier)) throw new TRPCError({ code: "BAD_REQUEST", message: "You're already at this tier or higher" });
    if (tierRank(input.requestedTier) >= 2 && !input.exportLicenceNumber) throw new TRPCError({ code: "BAD_REQUEST", message: "Exporter verification needs your export licence or customs export number" });
    if (input.requestedTier === "tier_3_audited" && !input.auditReportRef) throw new TRPCError({ code: "BAD_REQUEST", message: "Factory audit verification needs the auditor and report number" });
    const pending = await one(ctx.db, sql`select 1 from supplier_verifications where supplier_id = ${s.id} and status = 'pending'`);
    if (pending) throw new TRPCError({ code: "CONFLICT", message: "You already have a verification waiting for review" });
    await limit(ctx.db, `supplier-verify:${ctx.user.id}`, 5, 86_400_000);
    const paths: string[] = [];
    for (const d of input.documents) paths.push(await uploadPrivateDoc(`supplier-${s.id}`, d));
    const r = await one<{ id: number }>(ctx.db, sql`insert into supplier_verifications (supplier_id, submitted_by, requested_tier, registration_number, tax_number, export_licence_number, audit_report_ref, contact_name, contact_role, contact_phone, evidence_paths)
      values (${s.id}, ${ctx.user.id}, ${input.requestedTier}, ${input.registrationNumber}, ${input.taxNumber || null}, ${input.exportLicenceNumber || null}, ${input.auditReportRef || null},
        ${input.contactName}, ${input.contactRole}, ${input.contactPhone}, ${JSON.stringify(paths)}::jsonb) returning id`);
    return { id: r!.id };
  }),

  uploadProductImage: protectedProcedure.input(z.object({ dataUrl: z.string().max(5_000_000) })).mutation(async ({ ctx, input }) => {
    const s = await requireSupplier(ctx.db, ctx.user.id);
    await limit(ctx.db, `supplier-img:${ctx.user.id}`, 60, 3_600_000);
    return { url: await uploadProductImage(s.id, input.dataUrl) };
  }),

  saveProduct: protectedProcedure.input(productInput).mutation(async ({ ctx, input }) => {
    const s = await requireSupplier(ctx.db, ctx.user.id);
    const tiers: PriceTier[] = input.tiers.map((t) => ({ minQty: t.minQty, maxQty: t.maxQty, unitPriceUsd: t.unitPriceUsd }));
    const problems = validateTiers(tiers, input.moq);
    if (problems.length) throw new TRPCError({ code: "BAD_REQUEST", message: problems[0] });
    if (input.leadTimeDaysMin && input.leadTimeDaysMax && input.leadTimeDaysMax < input.leadTimeDaysMin) throw new TRPCError({ code: "BAD_REQUEST", message: "Longest lead time can't be shorter than the shortest" });
    if (input.sampleAvailable && input.samplePriceUsd === null) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter the sample price (0 if free)" });
    return ctx.db.transaction(async (tx) => {
      const values = sql`title = ${input.title}, description = ${input.description}, category = ${input.category}, hs_code = ${input.hsCode}, images = ${JSON.stringify(input.images)}::jsonb, moq = ${input.moq}, unit = ${input.unit},
        unit_weight_kg = ${input.unitWeightKg}, units_per_carton = ${input.unitsPerCarton}, carton_length_cm = ${input.cartonLengthCm}, carton_width_cm = ${input.cartonWidthCm}, carton_height_cm = ${input.cartonHeightCm},
        carton_weight_kg = ${input.cartonWeightKg}, incoterms = ${JSON.stringify([...new Set(input.incoterms)])}::jsonb, origin_port = ${input.originPort}, lead_time_days_min = ${input.leadTimeDaysMin},
        lead_time_days_max = ${input.leadTimeDaysMax}, sample_available = ${input.sampleAvailable}, sample_price_usd = ${input.sampleAvailable ? input.samplePriceUsd : null}, status = ${input.status}, updated_at = now()`;
      let id = input.id;
      if (id) {
        const own = await one(tx, sql`select 1 from supplier_products where id = ${id} and supplier_id = ${s.id}`);
        if (!own) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found" });
        await tx.execute(sql`update supplier_products set ${values} where id = ${id}`);
        await tx.execute(sql`delete from supplier_price_tiers where product_id = ${id}`);
      } else {
        await limit(tx, `supplier-product:${ctx.user.id}`, 200, 86_400_000);
        const r = await one<{ id: number }>(tx, sql`insert into supplier_products (supplier_id, title, category, moq) values (${s.id}, ${input.title}, ${input.category}, ${input.moq}) returning id`);
        id = r!.id;
        await tx.execute(sql`update supplier_products set ${values} where id = ${id}`);
      }
      for (const t of tiers) await tx.execute(sql`insert into supplier_price_tiers (product_id, min_qty, max_qty, unit_price_usd) values (${id}, ${t.minQty}, ${t.maxQty}, ${t.unitPriceUsd})`);
      return { id, visible: input.status === "active" && isTradeVisible(s.tier) };
    });
  }),

  setProductStatus: protectedProcedure.input(z.object({ id: z.number().int(), status: z.enum(["draft", "active", "archived"]) })).mutation(async ({ ctx, input }) => {
    const s = await requireSupplier(ctx.db, ctx.user.id);
    const r = await rows(ctx.db, sql`update supplier_products set status = ${input.status}, updated_at = now() where id = ${input.id} and supplier_id = ${s.id} returning id`);
    if (!r.length) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found" });
    return { ok: true };
  }),

  // ── RFQs and quotes ───────────────────────────────────────────────────────
  createRfq: protectedProcedure.input(rfqInput).mutation(async ({ ctx, input }) => {
    await limit(ctx.db, `rfq:${ctx.user.id}`, 20, 86_400_000, "You've posted a lot of requests today. Try again tomorrow.");
    let supplierId: number | null = input.supplierId ?? null;
    if (input.productId) {
      const p = await one<{ supplierId: number; moq: number; status: string; tier: string; ownerId: string | null }>(ctx.db, sql`select p.supplier_id as "supplierId", p.moq, p.status, s.verification_tier as tier, s.owner_id as "ownerId"
        from supplier_products p join suppliers s on s.id = p.supplier_id where p.id = ${input.productId}`);
      if (!p || p.status !== "active" || !isTradeVisible(p.tier)) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found" });
      if (p.ownerId === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "You can't request a quote from your own business" });
      if (input.quantity < p.moq) throw new TRPCError({ code: "BAD_REQUEST", message: `Minimum order is ${p.moq}. Ask for at least that many.` });
      supplierId = p.supplierId;
    } else if (supplierId) {
      const s = await one<{ tier: string; ownerId: string | null; status: string }>(ctx.db, sql`select verification_tier as tier, owner_id as "ownerId", status from suppliers where id = ${supplierId}`);
      if (!s || s.status !== "active" || !s.ownerId || !isTradeVisible(s.tier)) throw new TRPCError({ code: "BAD_REQUEST", message: "This supplier can't receive quote requests yet" });
      if (s.ownerId === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "You can't request a quote from your own business" });
    }
    const r = await one<{ id: number }>(ctx.db, sql`insert into rfqs (buyer_id, supplier_id, product_id, title, details, category, quantity, unit, target_unit_price_usd, incoterm, destination_city, needed_by)
      values (${ctx.user.id}, ${supplierId}, ${input.productId ?? null}, ${input.title}, ${input.details}, ${input.category}, ${input.quantity}, ${input.unit}, ${input.targetUnitPriceUsd},
        ${input.incoterm}, ${input.destinationCity}, ${input.neededBy ?? null}) returning id`);
    if (supplierId) {
      const owner = await one<{ ownerId: string }>(ctx.db, sql`select owner_id as "ownerId" from suppliers where id = ${supplierId}`);
      await notify(ctx.db, owner?.ownerId, "New quote request", `A buyer wants ${input.quantity} ${input.unit}(s): "${input.title}". Send your quote on PEZA.`);
    }
    return { id: r!.id };
  }),

  myRfqs: protectedProcedure.query(({ ctx }) => rows(ctx.db, sql`
    select r.id, r.title, r.category, r.quantity, r.unit, r.incoterm, r.status, r.created_at as "createdAt", r.expires_at as "expiresAt",
      s.name as "supplierName",
      (select count(*)::int from rfq_quotes q where q.rfq_id = r.id and q.status in ('submitted','accepted')) as "quoteCount",
      (select min(q.unit_price_usd)::text from rfq_quotes q where q.rfq_id = r.id and q.status = 'submitted') as "bestUnitPriceUsd"
    from rfqs r left join suppliers s on s.id = r.supplier_id where r.buyer_id = ${ctx.user.id} order by r.created_at desc limit 100`)),

  /** Open RFQs a verified supplier can quote on: public ones in any category, plus those sent to it. */
  openRfqs: protectedProcedure.input(z.object({ category: z.enum(TRADE_CATEGORY_KEYS).optional() }).optional()).query(async ({ ctx, input }) => {
    const s = await requireSupplier(ctx.db, ctx.user.id, { verified: true });
    return rows(ctx.db, sql`
      select r.id, r.title, r.category, r.quantity, r.unit, r.incoterm, r.destination_city as "destinationCity", r.destination_country as "destinationCountry", r.needed_by::text as "neededBy",
        r.target_unit_price_usd::text as "targetUnitPriceUsd", r.created_at as "createdAt", r.expires_at as "expiresAt", (r.supplier_id = ${s.id}) as "sentToYou",
        (select q.status from rfq_quotes q where q.rfq_id = r.id and q.supplier_id = ${s.id}) as "myQuoteStatus",
        (select count(*)::int from rfq_quotes q where q.rfq_id = r.id and q.status = 'submitted') as "quoteCount"
      from rfqs r where r.status = 'open' and r.expires_at > now() and r.buyer_id <> ${ctx.user.id}
        and (r.supplier_id is null or r.supplier_id = ${s.id}) ${input?.category ? sql`and r.category = ${input.category}` : sql``}
      order by (r.supplier_id = ${s.id}) desc nulls last, r.created_at desc limit 100`);
  }),

  rfq: protectedProcedure.input(z.object({ id: z.number().int() })).query(async ({ ctx, input }) => {
    const r = await one<{ id: number; buyerId: string; supplierId: number | null; status: string; expiresAt: Date } & Record<string, unknown>>(ctx.db, sql`
      select r.id, r.buyer_id as "buyerId", r.supplier_id as "supplierId", r.product_id as "productId", r.title, r.details, r.category, r.quantity, r.unit, r.target_unit_price_usd::text as "targetUnitPriceUsd",
        r.incoterm, r.destination_city as "destinationCity", r.destination_country as "destinationCountry", r.needed_by::text as "neededBy", r.status, r.awarded_quote_id as "awardedQuoteId",
        r.expires_at as "expiresAt", r.created_at as "createdAt", split_part(coalesce(b.name, 'Buyer'), ' ', 1) as "buyerFirstName",
        (select o.id from trade_orders o where o.rfq_id = r.id limit 1) as "orderId"
      from rfqs r join profiles b on b.id = r.buyer_id where r.id = ${input.id}`);
    if (!r) throw new TRPCError({ code: "NOT_FOUND", message: "Request not found" });
    const quoteCols = sql`q.id, q.supplier_id as "supplierId", q.unit_price_usd::text as "unitPriceUsd", q.quantity, q.incoterm, q.freight_usd::text as "freightUsd", q.insurance_usd::text as "insuranceUsd",
      q.lead_time_days as "leadTimeDays", q.valid_until::text as "validUntil", q.deposit_percent as "depositPercent", q.notes, q.status, q.updated_at as "updatedAt",
      s.name as "supplierName", s.slug as "supplierSlug", s.country as "supplierCountry", s.verification_tier as "supplierTier",
      (select t.id from deal_threads t where t.rfq_id = q.rfq_id and t.supplier_id = q.supplier_id and t.buyer_id = ${r.buyerId} limit 1) as "threadId"`;
    if (r.buyerId === ctx.user.id) {
      const quotes = await rows(ctx.db, sql`select ${quoteCols} from rfq_quotes q join suppliers s on s.id = q.supplier_id where q.rfq_id = ${r.id} and q.status <> 'withdrawn' order by q.unit_price_usd`);
      return { view: "buyer" as const, rfq: r, quotes, today: lusakaToday() };
    }
    const s = await mySupplier(ctx.db, ctx.user.id);
    const canSee = s && s.status === "active" && isTradeVisible(s.tier) && (r.supplierId === null || r.supplierId === s.id);
    if (!canSee && ctx.user.role !== "admin") throw new TRPCError({ code: "NOT_FOUND", message: "Request not found" });
    const { buyerId: _b, ...publicRfq } = r;
    void _b;
    const mine = s ? await one(ctx.db, sql`select ${quoteCols} from rfq_quotes q join suppliers s on s.id = q.supplier_id where q.rfq_id = ${r.id} and q.supplier_id = ${s.id}`) : undefined;
    return { view: "supplier" as const, rfq: publicRfq, myQuote: mine ?? null, today: lusakaToday() };
  }),

  submitQuote: protectedProcedure.input(quoteInput).mutation(async ({ ctx, input }) => {
    const s = await requireSupplier(ctx.db, ctx.user.id, { verified: true });
    if (input.validUntil < lusakaToday()) throw new TRPCError({ code: "BAD_REQUEST", message: "The quote must be valid until today or later" });
    await limit(ctx.db, `quote:${ctx.user.id}`, 100, 86_400_000);
    return ctx.db.transaction(async (tx) => {
      const r = await one<{ id: number; buyerId: string; supplierId: number | null; status: string; open: boolean; title: string; productId: number | null }>(tx, sql`
        select id, buyer_id as "buyerId", supplier_id as "supplierId", status, (expires_at > now()) as open, title, product_id as "productId" from rfqs where id = ${input.rfqId} for update`);
      if (!r || (r.supplierId !== null && r.supplierId !== s.id)) throw new TRPCError({ code: "NOT_FOUND", message: "Request not found" });
      if (r.status !== "open" || !r.open) throw new TRPCError({ code: "BAD_REQUEST", message: "This request is no longer taking quotes" });
      if (r.buyerId === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "You can't quote on your own request" });
      const existing = await one<{ id: number; status: string }>(tx, sql`select id, status from rfq_quotes where rfq_id = ${r.id} and supplier_id = ${s.id}`);
      if (existing && existing.status !== "submitted" && existing.status !== "withdrawn") throw new TRPCError({ code: "BAD_REQUEST", message: "This quote can no longer be changed" });
      const q = await one<{ id: number }>(tx, sql`insert into rfq_quotes (rfq_id, supplier_id, submitted_by, unit_price_usd, quantity, incoterm, freight_usd, insurance_usd, lead_time_days, valid_until, deposit_percent, notes)
        values (${r.id}, ${s.id}, ${ctx.user.id}, ${input.unitPriceUsd}, ${input.quantity}, ${input.incoterm}, ${input.freightUsd}, ${input.insuranceUsd}, ${input.leadTimeDays}, ${input.validUntil}, ${input.depositPercent}, ${input.notes})
        on conflict (rfq_id, supplier_id) do update set unit_price_usd = excluded.unit_price_usd, quantity = excluded.quantity, incoterm = excluded.incoterm, freight_usd = excluded.freight_usd,
          insurance_usd = excluded.insurance_usd, lead_time_days = excluded.lead_time_days, valid_until = excluded.valid_until, deposit_percent = excluded.deposit_percent, notes = excluded.notes,
          status = 'submitted', submitted_by = excluded.submitted_by, updated_at = now() returning id`);
      const threadId = await ensureThread(tx, { buyerId: r.buyerId, supplierId: s.id, contextKey: `rfq:${r.id}`, subject: r.title, rfqId: r.id, productId: r.productId });
      await postMessage(tx, { threadId, senderId: ctx.user.id, side: "supplier", kind: "quote", quoteId: q!.id });
      const total = quoteTotals(input).totalCents;
      await notify(tx, r.buyerId, existing ? "Quote updated" : "New quote received", `${s.name} quoted ${formatUsd(decimal(total))} for "${r.title}".`);
      return { id: q!.id, threadId, revised: !!existing };
    });
  }),

  withdrawQuote: protectedProcedure.input(z.object({ quoteId: z.number().int() })).mutation(async ({ ctx, input }) => {
    const s = await requireSupplier(ctx.db, ctx.user.id);
    const r = await rows(ctx.db, sql`update rfq_quotes set status = 'withdrawn', updated_at = now() where id = ${input.quoteId} and supplier_id = ${s.id} and status = 'submitted' returning id`);
    if (!r.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Only a pending quote can be withdrawn" });
    return { ok: true };
  }),

  cancelRfq: protectedProcedure.input(z.object({ id: z.number().int() })).mutation(async ({ ctx, input }) => {
    const r = await rows(ctx.db, sql`update rfqs set status = 'cancelled', updated_at = now() where id = ${input.id} and buyer_id = ${ctx.user.id} and status = 'open' returning id`);
    if (!r.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Only an open request can be cancelled" });
    await ctx.db.execute(sql`update rfq_quotes set status = 'declined', updated_at = now() where rfq_id = ${input.id} and status = 'submitted'`);
    return { ok: true };
  }),

  /** Accept a binding quote: award the RFQ, decline the rest, and open a trade order with escrow milestones. */
  acceptQuote: protectedProcedure.input(z.object({ quoteId: z.number().int() })).mutation(async ({ ctx, input }) => {
    await limit(ctx.db, `accept:${ctx.user.id}`, 20, 3_600_000);
    const result = await ctx.db.transaction(async (tx) => {
      const q = await one<{ id: number; rfqId: number; supplierId: number; unitPriceUsd: string; quantity: number; incoterm: string; freightUsd: string; insuranceUsd: string; leadTimeDays: number; validUntil: string; depositPercent: number; status: string }>(tx, sql`
        select id, rfq_id as "rfqId", supplier_id as "supplierId", unit_price_usd::text as "unitPriceUsd", quantity, incoterm, freight_usd::text as "freightUsd", insurance_usd::text as "insuranceUsd",
          lead_time_days as "leadTimeDays", valid_until::text as "validUntil", deposit_percent as "depositPercent", status from rfq_quotes where id = ${input.quoteId} for update`);
      if (!q) throw new TRPCError({ code: "NOT_FOUND", message: "Quote not found" });
      const r = await one<{ id: number; buyerId: string; status: string; title: string; unit: string; productId: number | null; destinationCity: string }>(tx, sql`
        select id, buyer_id as "buyerId", status, title, unit, product_id as "productId", destination_city as "destinationCity" from rfqs where id = ${q.rfqId} for update`);
      if (!r || r.buyerId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "Quote not found" });
      if (r.status !== "open") throw new TRPCError({ code: "BAD_REQUEST", message: "This request has already been closed" });
      if (q.status !== "submitted") throw new TRPCError({ code: "BAD_REQUEST", message: "This quote is no longer available" });
      if (q.validUntil < lusakaToday()) throw new TRPCError({ code: "BAD_REQUEST", message: "This quote has expired. Ask the supplier to send a new one." });
      const supplier = await one<{ name: string; ownerId: string | null; status: string; tier: string }>(tx, sql`select name, owner_id as "ownerId", status, verification_tier as tier from suppliers where id = ${q.supplierId}`);
      if (!supplier || supplier.status !== "active" || !isTradeVisible(supplier.tier)) throw new TRPCError({ code: "BAD_REQUEST", message: "This supplier can't take orders right now" });

      const t = quoteTotals(q);
      const milestones = planMilestones(t.totalCents, q.depositPercent);
      const o = await one<{ id: number }>(tx, sql`insert into trade_orders (buyer_id, supplier_id, rfq_id, quote_id, product_id, title, quantity, unit, unit_price_usd, goods_usd, freight_usd, insurance_usd, total_usd, incoterm, destination_city, lead_time_days, deposit_percent)
        values (${r.buyerId}, ${q.supplierId}, ${r.id}, ${q.id}, ${r.productId}, ${r.title}, ${q.quantity}, ${r.unit}, ${q.unitPriceUsd}, ${decimal(t.goodsCents)}, ${decimal(t.freightCents)}, ${decimal(t.insuranceCents)},
          ${decimal(t.totalCents)}, ${q.incoterm}, ${r.destinationCity}, ${q.leadTimeDays}, ${q.depositPercent}) returning id`);
      const orderId = o!.id;
      const orderNumber = `PZT-${String(orderId).padStart(6, "0")}`;
      await tx.execute(sql`update trade_orders set order_number = ${orderNumber} where id = ${orderId}`);
      for (const m of milestones) await tx.execute(sql`insert into escrow_milestones (order_id, seq, kind, label, percent, amount_usd) values (${orderId}, ${m.seq}, ${m.kind}, ${m.label}, ${m.percent}, ${decimal(m.amountCents)})`);
      await tx.execute(sql`update rfq_quotes set status = 'accepted', updated_at = now() where id = ${q.id}`);
      await tx.execute(sql`update rfq_quotes set status = 'declined', updated_at = now() where rfq_id = ${r.id} and id <> ${q.id} and status = 'submitted'`);
      await tx.execute(sql`update rfqs set status = 'awarded', awarded_quote_id = ${q.id}, updated_at = now() where id = ${r.id}`);
      await orderEvent(tx, { orderId, actorId: ctx.user.id, side: "buyer", action: "created", to: "pending_deposit", detail: { quoteId: q.id, totalUsd: decimal(t.totalCents), milestones: milestones.map((m) => ({ kind: m.kind, amountUsd: decimal(m.amountCents) })) } });
      const threadId = await ensureThread(tx, { buyerId: r.buyerId, supplierId: q.supplierId, contextKey: `rfq:${r.id}`, subject: r.title, rfqId: r.id, productId: r.productId });
      await tx.execute(sql`update deal_threads set trade_order_id = ${orderId} where id = ${threadId}`);
      await postMessage(tx, { threadId, senderId: null, side: "system", kind: "system", body: `Quote accepted. Order ${orderNumber} opened for ${formatUsd(decimal(t.totalCents))}. Next: pay the ${formatUsd(decimal(milestones[0].amountCents))} deposit into PEZA escrow.` });
      await notify(tx, supplier.ownerId, "Your quote was accepted", `Order ${orderNumber} for "${r.title}" is open. Production starts once PEZA confirms the deposit.`);
      return { orderId, orderNumber, threadId };
    });
    return result;
  }),

  // ── Deal room ─────────────────────────────────────────────────────────────
  threads: protectedProcedure.query(async ({ ctx }) => {
    return rows(ctx.db, sql`
      select t.id, t.subject, t.context_key as "contextKey", t.last_message_at as "lastMessageAt", t.last_message_preview as "lastMessagePreview", t.trade_order_id as "tradeOrderId",
        case when t.buyer_id = ${ctx.user.id} then 'buyer' else 'supplier' end as side,
        case when t.buyer_id = ${ctx.user.id} then s.name else coalesce(nullif(b.business_name, ''), b.name, 'Buyer') end as "counterpart",
        case when t.buyer_id = ${ctx.user.id} then s.verification_tier else null end as "counterpartTier",
        case when t.buyer_id = ${ctx.user.id} then (t.buyer_read_at is null or t.buyer_read_at < t.last_message_at) else (t.supplier_read_at is null or t.supplier_read_at < t.last_message_at) end as unread
      from deal_threads t join suppliers s on s.id = t.supplier_id join profiles b on b.id = t.buyer_id
      where t.buyer_id = ${ctx.user.id} or s.owner_id = ${ctx.user.id}
      order by t.last_message_at desc limit 100`);
  }),

  startThread: protectedProcedure.input(z.object({ supplierId: z.number().int(), productId: z.number().int().optional() })).mutation(async ({ ctx, input }) => {
    const s = await one<{ name: string; ownerId: string | null; tier: string; status: string }>(ctx.db, sql`select name, owner_id as "ownerId", verification_tier as tier, status from suppliers where id = ${input.supplierId}`);
    if (!s || s.status !== "active" || !s.ownerId || !isTradeVisible(s.tier)) throw new TRPCError({ code: "BAD_REQUEST", message: "This supplier can't receive messages yet" });
    if (s.ownerId === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "You can't message your own business" });
    let subject = s.name;
    if (input.productId) {
      const p = await one<{ title: string }>(ctx.db, sql`select title from supplier_products where id = ${input.productId} and supplier_id = ${input.supplierId} and status = 'active'`);
      if (!p) throw new TRPCError({ code: "NOT_FOUND", message: "Product not found" });
      subject = p.title;
    }
    await limit(ctx.db, `thread:${ctx.user.id}`, 40, 86_400_000);
    const id = await ensureThread(ctx.db, { buyerId: ctx.user.id, supplierId: input.supplierId, contextKey: input.productId ? `product:${input.productId}` : "direct", subject, productId: input.productId ?? null });
    return { id };
  }),

  thread: protectedProcedure.input(z.object({ id: z.number().int(), before: z.date().optional(), limit: z.number().int().min(1).max(100).default(40) })).query(async ({ ctx, input }) => {
    const t = await threadFor(ctx.db, input.id, ctx.user.id);
    const head = await one<Record<string, unknown>>(ctx.db, sql`
      select t.id, t.subject, t.product_id as "productId", t.rfq_id as "rfqId", t.trade_order_id as "tradeOrderId", s.id as "supplierId", s.name as "supplierName", s.slug as "supplierSlug",
        s.verification_tier as "supplierTier", s.languages as "supplierLanguages", coalesce(nullif(b.business_name, ''), b.name, 'Buyer') as "buyerName", b.preferred_language as "buyerLanguage",
        o.order_number as "orderNumber", o.status as "orderStatus"
      from deal_threads t join suppliers s on s.id = t.supplier_id join profiles b on b.id = t.buyer_id left join trade_orders o on o.id = t.trade_order_id where t.id = ${t.id}`);
    const msgs = await rows<{ id: number; senderSide: string; kind: string; body: string; mediaPath: string | null; mediaMime: string | null; mediaSeconds: number | null; quoteId: number | null; language: string | null; translations: Record<string, string>; createdAt: Date }>(ctx.db, sql`
      select id, sender_side as "senderSide", kind, body, media_path as "mediaPath", media_mime as "mediaMime", media_seconds as "mediaSeconds", quote_id as "quoteId", language, translations, created_at as "createdAt"
      from deal_messages where thread_id = ${t.id} ${input.before ? sql`and created_at < ${input.before}` : sql``} order by created_at desc, id desc limit ${input.limit}`);
    const quoteIds = [...new Set(msgs.map((m) => m.quoteId).filter((x): x is number => !!x))];
    const quotes = quoteIds.length ? await rows<{ id: number } & Record<string, unknown>>(ctx.db, sql`
      select id, rfq_id as "rfqId", unit_price_usd::text as "unitPriceUsd", quantity, incoterm, freight_usd::text as "freightUsd", insurance_usd::text as "insuranceUsd", lead_time_days as "leadTimeDays",
        valid_until::text as "validUntil", deposit_percent as "depositPercent", notes, status from rfq_quotes where id in ${sql`(${sql.join(quoteIds.map((i) => sql`${i}`), sql`, `)})`}`) : [];
    const urls = await dealMediaUrls(msgs.map((m) => m.mediaPath).filter((p): p is string => !!p));
    await ctx.db.execute(t.side === "buyer" ? sql`update deal_threads set buyer_read_at = now() where id = ${t.id}` : sql`update deal_threads set supplier_read_at = now() where id = ${t.id}`);
    return {
      thread: { ...head, side: t.side },
      messages: msgs.reverse().map(({ mediaPath, ...m }) => ({ ...m, mine: m.senderSide === t.side, mediaUrl: mediaPath ? urls[mediaPath] ?? null : null, quote: m.quoteId ? quotes.find((q) => q.id === m.quoteId) ?? null : null })),
      hasMore: msgs.length === input.limit,
      today: lusakaToday(),
      translationEnabled: translationEnabled(),
    };
  }),

  send: protectedProcedure.input(z.object({
    threadId: z.number().int(),
    kind: z.enum(["text", "voice", "image", "video"]),
    body: z.string().trim().max(4000).default(""),
    mediaDataUrl: z.string().max(4_500_000).optional(),
    mediaSeconds: z.number().int().min(1).max(600).optional(),
    language: z.enum(DEAL_LANGUAGE_KEYS).optional(),
  })).mutation(async ({ ctx, input }) => {
    const t = await threadFor(ctx.db, input.threadId, ctx.user.id);
    await limit(ctx.db, `deal-msg:${ctx.user.id}`, 120, 3_600_000, "You're sending messages very fast. Please wait a moment.");
    if (input.kind === "text") {
      if (!input.body) throw new TRPCError({ code: "BAD_REQUEST", message: "Type a message" });
      return postMessage(ctx.db, { threadId: t.id, senderId: ctx.user.id, side: t.side, kind: "text", body: input.body, language: input.language ?? null });
    }
    if (!input.mediaDataUrl) throw new TRPCError({ code: "BAD_REQUEST", message: "Attach the file" });
    await limit(ctx.db, `deal-media:${ctx.user.id}`, 40, 3_600_000, "You've sent a lot of files. Please wait a while.");
    const up = await uploadDealMedia(t.id, input.mediaDataUrl);
    if (up.kind !== input.kind) throw new TRPCError({ code: "BAD_REQUEST", message: `That file isn't a ${input.kind === "voice" ? "voice note" : input.kind}` });
    return postMessage(ctx.db, { threadId: t.id, senderId: ctx.user.id, side: t.side, kind: input.kind, body: input.body, mediaPath: up.path, mediaMime: up.mime, mediaSeconds: input.mediaSeconds ?? null, language: input.language ?? null });
  }),

  translate: protectedProcedure.input(z.object({ messageId: z.number().int(), to: z.enum(DEAL_LANGUAGE_KEYS) })).mutation(async ({ ctx, input }) => {
    const m = await one<{ threadId: number; body: string; translations: Record<string, string> }>(ctx.db, sql`select thread_id as "threadId", body, translations from deal_messages where id = ${input.messageId}`);
    if (!m) throw new TRPCError({ code: "NOT_FOUND", message: "Message not found" });
    await threadFor(ctx.db, m.threadId, ctx.user.id);
    if (m.translations?.[input.to]) return { text: m.translations[input.to], cached: true };
    if (!translationEnabled()) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Translation isn't switched on yet" });
    if (!m.body.trim()) throw new TRPCError({ code: "BAD_REQUEST", message: "Nothing to translate" });
    await limit(ctx.db, `translate:${ctx.user.id}`, 200, 3_600_000);
    const text = await translateText(m.body, input.to);
    if (!text) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Translation failed. Try again in a moment." });
    await ctx.db.execute(sql`update deal_messages set translations = translations || ${JSON.stringify({ [input.to]: text })}::jsonb where id = ${input.messageId}`);
    return { text, cached: false };
  }),

  // ── Trade orders & escrow ─────────────────────────────────────────────────
  myOrders: protectedProcedure.query(async ({ ctx }) => {
    return rows(ctx.db, sql`
      select o.id, o.order_number as "orderNumber", o.title, o.quantity, o.unit, o.total_usd::text as "totalUsd", o.status, o.created_at as "createdAt", o.updated_at as "updatedAt",
        case when o.buyer_id = ${ctx.user.id} then 'buyer' else 'supplier' end as side, s.name as "supplierName"
      from trade_orders o join suppliers s on s.id = o.supplier_id where o.buyer_id = ${ctx.user.id} or s.owner_id = ${ctx.user.id}
      order by o.updated_at desc limit 100`);
  }),

  order: protectedProcedure.input(z.object({ id: z.number().int() })).query(async ({ ctx, input }) => {
    const o = await one<{ id: number; buyerId: string; ownerId: string | null; status: TradeOrderStatus } & Record<string, unknown>>(ctx.db, sql`
      select o.id, o.order_number as "orderNumber", o.buyer_id as "buyerId", s.owner_id as "ownerId", o.supplier_id as "supplierId", s.name as "supplierName", s.slug as "supplierSlug", s.verification_tier as "supplierTier",
        coalesce(nullif(b.business_name, ''), b.name, 'Buyer') as "buyerName", o.rfq_id as "rfqId", o.title, o.quantity, o.unit, o.unit_price_usd::text as "unitPriceUsd", o.goods_usd::text as "goodsUsd",
        o.freight_usd::text as "freightUsd", o.insurance_usd::text as "insuranceUsd", o.total_usd::text as "totalUsd", o.incoterm, o.destination_city as "destinationCity", o.lead_time_days as "leadTimeDays",
        o.deposit_percent as "depositPercent", o.status, o.tracking_ref as "trackingRef", o.created_at as "createdAt", o.updated_at as "updatedAt",
        (select t.id from deal_threads t where t.trade_order_id = o.id limit 1) as "threadId"
      from trade_orders o join suppliers s on s.id = o.supplier_id join profiles b on b.id = o.buyer_id where o.id = ${input.id}`);
    const isAdmin = ctx.user.role === "admin";
    if (!o || (o.buyerId !== ctx.user.id && o.ownerId !== ctx.user.id && !isAdmin)) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
    const side: TradeActor = o.buyerId === ctx.user.id ? "buyer" : o.ownerId === ctx.user.id ? "supplier" : "admin";
    const milestones = await rows<{ id: number; seq: number; kind: MilestoneKind; label: string; percent: number; amountUsd: string; status: MilestoneStatus; paymentRef: string | null; fundedAt: Date | null; settledAt: Date | null }>(ctx.db, sql`
      select id, seq, kind, label, percent, amount_usd::text as "amountUsd", status, payment_ref as "paymentRef", funded_at as "fundedAt", settled_at as "settledAt" from escrow_milestones where order_id = ${o.id} order by seq`);
    const events = await rows(ctx.db, sql`select e.id, e.actor_side as "actorSide", e.action, e.from_status as "fromStatus", e.to_status as "toStatus", e.note, e.detail, e.created_at as "createdAt", p.name as "actorName"
      from trade_order_events e left join profiles p on p.id = e.actor_id where e.order_id = ${o.id} order by e.created_at, e.id`);
    const { buyerId: _b, ownerId: _o, ...order } = o;
    void _b; void _o;
    const next = nextStatuses(o.status, side).map((to) => ({ to, label: ORDER_STATUS_LABEL[to], check: canTransition({ from: o.status, to, actor: side, milestones, note: "x", trackingRef: "x" }) }));
    return { order, side, milestones, events, next, isAdmin };
  }),

  setOrderStatus: protectedProcedure.input(z.object({
    id: z.number().int(), to: z.enum(ORDER_STATUSES), note: z.string().trim().max(1000).optional(), trackingRef: z.string().trim().max(100).optional(), asAdmin: z.boolean().default(false),
  })).mutation(async ({ ctx, input }) => {
    return ctx.db.transaction(async (tx) => {
      const o = await one<{ id: number; orderNumber: string; buyerId: string; ownerId: string | null; status: TradeOrderStatus; title: string }>(tx, sql`
        select o.id, o.order_number as "orderNumber", o.buyer_id as "buyerId", s.owner_id as "ownerId", o.status, o.title from trade_orders o join suppliers s on s.id = o.supplier_id where o.id = ${input.id} for update of o`);
      if (!o) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
      let side: TradeActor;
      if (input.asAdmin) { adminOnly(ctx.user.role); side = "admin"; }
      else if (o.buyerId === ctx.user.id) side = "buyer";
      else if (o.ownerId === ctx.user.id) side = "supplier";
      else throw new TRPCError({ code: "NOT_FOUND", message: "Order not found" });
      const milestones = await rows<{ id: number; kind: MilestoneKind; status: MilestoneStatus }>(tx, sql`select id, kind, status from escrow_milestones where order_id = ${o.id} order by seq for update`);
      const check = canTransition({ from: o.status, to: input.to, actor: side, milestones, note: input.note, trackingRef: input.trackingRef });
      if (!check.ok) throw new TRPCError({ code: "BAD_REQUEST", message: check.message });
      await tx.execute(sql`update trade_orders set status = ${input.to}, ${input.to === "shipped" && input.trackingRef ? sql`tracking_ref = ${input.trackingRef},` : sql``} updated_at = now() where id = ${o.id}`);
      await orderEvent(tx, { orderId: o.id, actorId: ctx.user.id, side, action: "status", from: o.status, to: input.to, note: input.note ?? null, detail: input.trackingRef ? { trackingRef: input.trackingRef } : {} });
      const settle = settlementFor(input.to);
      if (settle) {
        const target = settle === "release" ? "released" : "refunded";
        const moved = await rows<{ id: number; amountUsd: string; kind: string }>(tx, sql`update escrow_milestones set status = ${target}, settled_at = now(), settled_by = ${ctx.user.id}
          where order_id = ${o.id} and status = 'funded' returning id, amount_usd::text as "amountUsd", kind`);
        if (moved.length) await orderEvent(tx, { orderId: o.id, actorId: ctx.user.id, side, action: settle === "release" ? "escrow_released" : "escrow_refunded", detail: { milestones: moved } });
      }
      const label = ORDER_STATUS_LABEL[input.to];
      const thread = await one<{ id: number }>(tx, sql`select id from deal_threads where trade_order_id = ${o.id} limit 1`);
      if (thread) await postMessage(tx, { threadId: thread.id, senderId: null, side: "system", kind: "system", body: `Order ${o.orderNumber} is now: ${label}.${input.trackingRef ? ` Tracking: ${input.trackingRef}.` : ""}${input.note ? ` Note: ${input.note}` : ""}` });
      const msg = `Order ${o.orderNumber} ("${o.title}") is now: ${label}.`;
      if (side !== "buyer") await notify(tx, o.buyerId, `Order ${label.toLowerCase()}`, msg);
      if (side !== "supplier") await notify(tx, o.ownerId, `Order ${label.toLowerCase()}`, msg);
      if (side === "admin") await audit(tx, ctx.user.id, "trade_order_status", "trade_order", o.id, { from: o.status, to: input.to, note: input.note ?? null });
      return { ok: true, status: input.to };
    });
  }),

  // ── PEZA admin: verification, escrow funds, disputes ──────────────────────
  adminOverview: adminProcedure.query(async ({ ctx }) => {
    const c = await one<{ verifications: number; awaitingFunds: number; disputes: number; active: number }>(ctx.db, sql`select
      (select count(*)::int from supplier_verifications where status = 'pending') as verifications,
      (select count(distinct order_id)::int from escrow_milestones m join trade_orders o on o.id = m.order_id where m.status = 'awaiting_funds' and o.status not in ('cancelled','completed')) as "awaitingFunds",
      (select count(*)::int from trade_orders where status = 'disputed') as disputes,
      (select count(*)::int from trade_orders where status in ('pending_deposit','in_production','shipped','delivered')) as active`);
    return c!;
  }),

  adminVerifications: adminProcedure.input(z.object({ status: z.enum(["pending", "approved", "rejected"]).default("pending") })).query(({ ctx, input }) => rows(ctx.db, sql`
    select v.id, v.supplier_id as "supplierId", s.name as "supplierName", s.slug as "supplierSlug", s.country, s.city, s.verification_tier as "currentTier", v.requested_tier as "requestedTier",
      v.registration_number as "registrationNumber", v.tax_number as "taxNumber", v.export_licence_number as "exportLicenceNumber", v.audit_report_ref as "auditReportRef",
      v.contact_name as "contactName", v.contact_role as "contactRole", v.contact_phone as "contactPhone", jsonb_array_length(v.evidence_paths)::int as "documentCount",
      v.status, v.review_note as "reviewNote", v.created_at as "createdAt", v.reviewed_at as "reviewedAt"
    from supplier_verifications v join suppliers s on s.id = v.supplier_id where v.status = ${input.status} order by v.created_at limit 100`)),

  verificationDocument: adminProcedure.input(z.object({ id: z.number().int(), index: z.number().int().min(0).max(3) })).mutation(async ({ ctx, input }) => {
    const v = await one<{ paths: string[] }>(ctx.db, sql`select evidence_paths as paths from supplier_verifications where id = ${input.id}`);
    const path = v?.paths?.[input.index];
    if (!path) throw new TRPCError({ code: "NOT_FOUND", message: "Document not found" });
    await audit(ctx.db, ctx.user.id, "view_supplier_document", "supplier_verification", input.id, { index: input.index });
    return { url: await privateDocUrl(path) };
  }),

  reviewVerification: adminProcedure.input(z.object({ id: z.number().int(), decision: z.enum(["approve", "reject"]), note: z.string().trim().max(500).optional() })).mutation(async ({ ctx, input }) => {
    if (input.decision === "reject" && !input.note) throw new TRPCError({ code: "BAD_REQUEST", message: "Give the supplier a reason" });
    return ctx.db.transaction(async (tx) => {
      const v = await one<{ supplierId: number; requestedTier: VerificationTier; status: string; ownerId: string | null }>(tx, sql`
        select v.supplier_id as "supplierId", v.requested_tier as "requestedTier", v.status, s.owner_id as "ownerId" from supplier_verifications v join suppliers s on s.id = v.supplier_id where v.id = ${input.id} for update of v`);
      if (!v) throw new TRPCError({ code: "NOT_FOUND", message: "Verification not found" });
      if (v.status !== "pending") throw new TRPCError({ code: "BAD_REQUEST", message: "Already reviewed" });
      await tx.execute(sql`update supplier_verifications set status = ${input.decision === "approve" ? "approved" : "rejected"}, review_note = ${input.note ?? null}, reviewed_by = ${ctx.user.id}, reviewed_at = now() where id = ${input.id}`);
      if (input.decision === "approve") await tx.execute(sql`update suppliers set verification_tier = ${v.requestedTier}, verified = true, verified_at = now(), verified_by = ${ctx.user.id}, updated_at = now() where id = ${v.supplierId}`);
      await audit(tx, ctx.user.id, `supplier_verification_${input.decision}`, "supplier", v.supplierId, { verificationId: input.id, tier: v.requestedTier, note: input.note ?? null });
      const label = VERIFICATION_TIERS[v.requestedTier].label;
      await notify(tx, v.ownerId, input.decision === "approve" ? `Verified: ${label}` : "Verification not approved", input.decision === "approve" ? `PEZA verified your business as "${label}". Your active products are now visible to buyers.` : `PEZA couldn't verify your business yet: ${input.note}`);
      return { ok: true };
    });
  }),

  adminOrders: adminProcedure.input(z.object({ filter: z.enum(["awaiting_funds", "disputed", "active", "all"]).default("awaiting_funds") })).query(({ ctx, input }) => {
    const where = { awaiting_funds: sql`exists (select 1 from escrow_milestones m where m.order_id = o.id and m.status = 'awaiting_funds') and o.status not in ('cancelled','completed')`, disputed: sql`o.status = 'disputed'`, active: sql`o.status in ('pending_deposit','in_production','shipped','delivered')`, all: sql`true` }[input.filter];
    return rows(ctx.db, sql`select o.id, o.order_number as "orderNumber", o.title, o.total_usd::text as "totalUsd", o.status, o.updated_at as "updatedAt", s.name as "supplierName",
        coalesce(nullif(b.business_name, ''), b.name) as "buyerName",
        (select json_agg(json_build_object('id', m.id, 'kind', m.kind, 'label', m.label, 'amountUsd', m.amount_usd::text, 'status', m.status) order by m.seq) from escrow_milestones m where m.order_id = o.id) as milestones
      from trade_orders o join suppliers s on s.id = o.supplier_id join profiles b on b.id = o.buyer_id where ${where} order by o.updated_at desc limit 100`);
  }),

  /** PEZA has matched incoming money to a milestone. Funding the deposit starts production. */
  confirmFunds: adminProcedure.input(z.object({ milestoneId: z.number().int(), paymentRef: z.string().trim().min(3, "Enter the bank or mobile-money reference").max(120) })).mutation(async ({ ctx, input }) => {
    return ctx.db.transaction(async (tx) => {
      const m = await one<{ id: number; orderId: number; kind: MilestoneKind; status: MilestoneStatus; amountUsd: string }>(tx, sql`select id, order_id as "orderId", kind, status, amount_usd::text as "amountUsd" from escrow_milestones where id = ${input.milestoneId} for update`);
      if (!m) throw new TRPCError({ code: "NOT_FOUND", message: "Payment step not found" });
      if (m.status !== "awaiting_funds") throw new TRPCError({ code: "BAD_REQUEST", message: "This payment is already recorded" });
      const o = await one<{ status: TradeOrderStatus; orderNumber: string; buyerId: string; ownerId: string | null }>(tx, sql`select o.status, o.order_number as "orderNumber", o.buyer_id as "buyerId", s.owner_id as "ownerId" from trade_orders o join suppliers s on s.id = o.supplier_id where o.id = ${m.orderId} for update of o`);
      if (!o || o.status === "cancelled" || o.status === "completed") throw new TRPCError({ code: "BAD_REQUEST", message: "This order is closed" });
      await tx.execute(sql`update escrow_milestones set status = 'funded', payment_ref = ${input.paymentRef}, funded_at = now(), funded_by = ${ctx.user.id} where id = ${m.id}`);
      await orderEvent(tx, { orderId: m.orderId, actorId: ctx.user.id, side: "admin", action: "escrow_funded", detail: { milestoneId: m.id, kind: m.kind, amountUsd: m.amountUsd, paymentRef: input.paymentRef } });
      await audit(tx, ctx.user.id, "escrow_funded", "trade_order", m.orderId, { milestoneId: m.id, amountUsd: m.amountUsd, paymentRef: input.paymentRef });
      let status = o.status;
      if (m.kind === "deposit" && o.status === "pending_deposit") {
        const all = await rows<{ kind: MilestoneKind; status: MilestoneStatus }>(tx, sql`select kind, status from escrow_milestones where order_id = ${m.orderId}`);
        if (canTransition({ from: "pending_deposit", to: "in_production", actor: "admin", milestones: all }).ok) {
          await tx.execute(sql`update trade_orders set status = 'in_production', updated_at = now() where id = ${m.orderId}`);
          await orderEvent(tx, { orderId: m.orderId, actorId: ctx.user.id, side: "admin", action: "status", from: "pending_deposit", to: "in_production", note: "Deposit confirmed in escrow" });
          status = "in_production";
        }
      }
      const amount = formatUsd(m.amountUsd);
      const thread = await one<{ id: number }>(tx, sql`select id from deal_threads where trade_order_id = ${m.orderId} limit 1`);
      const body = m.kind === "deposit" ? `PEZA received the ${amount} deposit for order ${o.orderNumber}. Production can start.` : `PEZA received the ${amount} balance for order ${o.orderNumber}. It's held in escrow until the buyer accepts the goods. The supplier can ship.`;
      if (thread) await postMessage(tx, { threadId: thread.id, senderId: null, side: "system", kind: "system", body });
      await notify(tx, o.buyerId, "Payment received", body);
      await notify(tx, o.ownerId, "Payment received", body);
      return { ok: true, status };
    });
  }),
});

