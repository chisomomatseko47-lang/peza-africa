import { z } from "zod";
import { randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql, type SQL } from "drizzle-orm";
import { router, publicProcedure, protectedProcedure } from "../trpc.js";
import { schema } from "../../db/index.js";
import { uploadStoryImage } from "../lib/storage.js";
import { STORY_CATEGORY_KEYS, STORY_LIMITS, autoExcerpt, plainText, slugify } from "../../shared/stories.js";

type Db = { execute: (q: SQL) => Promise<unknown> };
async function rows<T>(db: Db, q: SQL): Promise<T[]> { return (await db.execute(q)) as unknown as T[]; }

type Viewer = { id: string; role: string } | null;
const VISIBLE = sql`(p.is_active and (p.vendor_id is null or exists (select 1 from profiles sp where sp.id = p.vendor_id and sp.seller_status = 'approved')))`;

/** Approved sellers and PEZA staff can write. Read fresh: ctx.user can be cached briefly. */
async function writerAccess(db: Db, userId: string) {
  const [me] = await rows<{ role: string; sellerStatus: string | null }>(db, sql`select role, seller_status as "sellerStatus" from profiles where id = ${userId}`);
  const isStaff = me?.role === "admin";
  const allowed = isStaff || me?.sellerStatus === "approved";
  const reason = allowed ? null : me?.sellerStatus === "pending" ? "You can write once PEZA approves your seller account." : "Stories are written by PEZA sellers and staff. Apply to sell on PEZA to start writing.";
  return { allowed, isStaff, reason };
}
async function requireWriter(db: Db, userId: string) {
  const a = await writerAccess(db, userId);
  if (!a.allowed) throw new TRPCError({ code: "FORBIDDEN", message: a.reason! });
  return a;
}
function requireAdmin(user: Viewer) {
  if (user?.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Admin account required" });
}

const cardCols = sql`s.id, s.slug, s.title, s.excerpt, s.cover_image as "coverImage", s.category, s.published_at as "publishedAt", s.views, s.likes, s.featured,
  length(s.body) as "bodyLength", coalesce(nullif(a.business_name, ''), a.name, 'PEZA') as "author", a.role = 'admin' as "byStaff"`;
type Card = { id: number; slug: string; title: string; excerpt: string | null; coverImage: string | null; category: string; publishedAt: Date; views: number; likes: number; featured: boolean; bodyLength: number; author: string; byStaff: boolean };

const draftInput = z.object({
  id: z.number().int().optional(),
  title: z.string().trim().min(5, "Give your story a title").max(STORY_LIMITS.title),
  excerpt: z.string().trim().max(STORY_LIMITS.excerpt).optional(),
  coverImage: z.string().url().max(1000).optional().or(z.literal("")),
  body: z.string().max(STORY_LIMITS.body),
  category: z.enum(STORY_CATEGORY_KEYS),
  productIds: z.array(z.number().int()).max(STORY_LIMITS.products).default([]),
});

async function ownStory(db: Db, id: number, userId: string, isStaff: boolean) {
  const [s] = await rows<{ id: number; authorId: string; status: string; slug: string }>(db, sql`select id, author_id as "authorId", status, slug from stories where id = ${id}`);
  if (!s) throw new TRPCError({ code: "NOT_FOUND", message: "Story not found" });
  if (s.authorId !== userId && !isStaff) throw new TRPCError({ code: "FORBIDDEN", message: "You can only change your own stories" });
  return s;
}

export const storiesRouter = router({
  // ── Reading ────────────────────────────────────────────────────────────────
  list: publicProcedure.input(z.object({ category: z.enum(STORY_CATEGORY_KEYS).optional(), limit: z.number().int().min(1).max(50).default(12), offset: z.number().int().min(0).default(0) })).query(async ({ ctx, input }) => {
    const cat = input.category ? sql`and s.category = ${input.category}` : sql``;
    const list = await rows<Card & { total: number }>(ctx.db, sql`
      select ${cardCols}, count(*) over()::int as "total" from stories s join profiles a on a.id = s.author_id
      where s.status = 'published' ${cat} order by s.featured desc, s.published_at desc limit ${input.limit} offset ${input.offset}`);
    return { stories: list, total: list[0]?.total ?? 0 };
  }),
  latest: publicProcedure.input(z.object({ limit: z.number().int().min(1).max(10).default(3) }).optional()).query(({ ctx, input }) =>
    rows<Card>(ctx.db, sql`select ${cardCols} from stories s join profiles a on a.id = s.author_id where s.status = 'published' order by s.published_at desc limit ${input?.limit ?? 3}`)),

  bySlug: publicProcedure.input(z.object({ slug: z.string().max(120) })).query(async ({ ctx, input }) => {
    const [s] = await rows<{ id: number; slug: string; title: string; excerpt: string | null; coverImage: string | null; body: string; category: string; status: string; reviewNote: string | null; publishedAt: Date | null; updatedAt: Date; views: number; likes: number; authorId: string; author: string; authorName: string | null; authorCity: string | null; authorType: string | null; byStaff: boolean }>(ctx.db, sql`
      select s.id, s.slug, s.title, s.excerpt, s.cover_image as "coverImage", s.body, s.category, s.status, s.review_note as "reviewNote", s.published_at as "publishedAt", s.updated_at as "updatedAt", s.views, s.likes,
        s.author_id as "authorId", coalesce(nullif(a.business_name, ''), a.name, 'PEZA') as "author", a.name as "authorName", a.city as "authorCity", a.business_type as "authorType", a.role = 'admin' as "byStaff"
      from stories s join profiles a on a.id = s.author_id where s.slug = ${input.slug}`);
    const viewer = ctx.user as Viewer;
    const canPreview = !!s && (s.authorId === viewer?.id || viewer?.role === "admin");
    if (!s || (s.status !== "published" && !canPreview)) return null;
    const products = await rows<{ id: number; name: string; price: string; comparePrice: string | null; image: string; vendor: string; stock: number }>(ctx.db, sql`
      select p.id, p.name, p.price, p.compare_price as "comparePrice", p.image, p.vendor, p.stock from story_products sp join products p on p.id = sp.product_id
      where sp.story_id = ${s.id} and ${VISIBLE} order by sp.position`);
    const [liked] = viewer ? await rows<{ n: number }>(ctx.db, sql`select count(*)::int as n from story_likes where story_id = ${s.id} and user_id = ${viewer.id}`) : [{ n: 0 }];
    const more = await rows<Card>(ctx.db, sql`select ${cardCols} from stories s join profiles a on a.id = s.author_id where s.status = 'published' and s.id <> ${s.id}
      order by (s.category = ${s.category}) desc, s.published_at desc limit 3`);
    return { story: { ...s, isMine: s.authorId === viewer?.id, isPreview: s.status !== "published" }, products, likedByMe: liked.n > 0, more };
  }),
  view: publicProcedure.input(z.object({ id: z.number().int() })).mutation(async ({ ctx, input }) => {
    await ctx.db.execute(sql`update stories set views = views + 1 where id = ${input.id} and status = 'published'`);
    return { ok: true };
  }),
  like: protectedProcedure.input(z.object({ id: z.number().int() })).mutation(async ({ ctx, input }) => {
    return ctx.db.transaction(async (tx) => {
      const removed = await rows<{ storyId: number }>(tx, sql`delete from story_likes where story_id = ${input.id} and user_id = ${ctx.user.id} returning story_id as "storyId"`);
      if (removed.length === 0) await tx.execute(sql`insert into story_likes (story_id, user_id) select id, ${ctx.user.id} from stories where id = ${input.id} and status = 'published' on conflict do nothing`);
      const [s] = await rows<{ likes: number }>(tx, sql`update stories set likes = (select count(*) from story_likes where story_id = ${input.id}) where id = ${input.id} returning likes`);
      return { liked: removed.length === 0, likes: s?.likes ?? 0 };
    });
  }),

  // ── Writing ────────────────────────────────────────────────────────────────
  access: protectedProcedure.query(async ({ ctx }) => writerAccess(ctx.db, ctx.user.id)),
  mine: protectedProcedure.query(async ({ ctx }) => rows<{ id: number; slug: string; title: string; coverImage: string | null; category: string; status: string; reviewNote: string | null; views: number; likes: number; updatedAt: Date; publishedAt: Date | null }>(ctx.db, sql`
    select id, slug, title, cover_image as "coverImage", category, status, review_note as "reviewNote", views, likes, updated_at as "updatedAt", published_at as "publishedAt"
    from stories where author_id = ${ctx.user.id} and status <> 'archived' order by updated_at desc`)),
  forEdit: protectedProcedure.input(z.object({ id: z.number().int() })).query(async ({ ctx, input }) => {
    const access = await requireWriter(ctx.db, ctx.user.id);
    await ownStory(ctx.db, input.id, ctx.user.id, access.isStaff);
    const [s] = await rows<{ id: number; slug: string; title: string; excerpt: string | null; coverImage: string | null; body: string; category: string; status: string; reviewNote: string | null }>(ctx.db, sql`
      select id, slug, title, excerpt, cover_image as "coverImage", body, category, status, review_note as "reviewNote" from stories where id = ${input.id}`);
    const products = await rows<{ id: number; name: string; image: string; price: string }>(ctx.db, sql`select p.id, p.name, p.image, p.price from story_products sp join products p on p.id = sp.product_id where sp.story_id = ${input.id} order by sp.position`);
    return { ...s, products };
  }),
  save: protectedProcedure.input(draftInput).mutation(async ({ ctx, input }) => {
    const access = await requireWriter(ctx.db, ctx.user.id);
    return ctx.db.transaction(async (tx) => {
      const fields = { title: input.title, excerpt: input.excerpt || null, cover: input.coverImage || null, body: input.body, category: input.category };
      let id = input.id, slug: string, status = "draft";
      if (id) {
        const s = await ownStory(tx, id, ctx.user.id, access.isStaff);
        slug = s.slug;
        // Changing a published or submitted story sends it back for review (staff edits stay live).
        status = s.status === "published" && access.isStaff ? "published" : s.status === "published" || s.status === "pending" ? "pending" : "draft";
        await tx.execute(sql`update stories set title = ${fields.title}, excerpt = ${fields.excerpt}, cover_image = ${fields.cover}, body = ${fields.body}, category = ${fields.category}, status = ${status},
          submitted_at = case when ${status} = 'pending' then now() else submitted_at end, updated_at = now() where id = ${id}`);
      } else {
        slug = `${slugify(input.title)}-${randomBytes(3).toString("hex")}`;
        const [created] = await rows<{ id: number }>(tx, sql`insert into stories (slug, author_id, title, excerpt, cover_image, body, category) values (${slug}, ${ctx.user.id}, ${fields.title}, ${fields.excerpt}, ${fields.cover}, ${fields.body}, ${fields.category}) returning id`);
        id = created.id;
      }
      await tx.execute(sql`delete from story_products where story_id = ${id}`);
      const productIds = [...new Set(input.productIds)];
      if (productIds.length) {
        await tx.execute(sql`insert into story_products (story_id, product_id, position) select ${id}, p.id, array_position(${sql.raw(`array[${productIds.map(Number).join(",")}]::int[]`)}, p.id) from products p where p.id in ${sql`(${sql.join(productIds.map((p) => sql`${p}`), sql`, `)})`} and ${VISIBLE}`);
      }
      return { id, slug, status };
    });
  }),
  submit: protectedProcedure.input(z.object({ id: z.number().int() })).mutation(async ({ ctx, input }) => {
    const access = await requireWriter(ctx.db, ctx.user.id);
    const s = await ownStory(ctx.db, input.id, ctx.user.id, access.isStaff);
    if (!["draft", "rejected"].includes(s.status)) throw new TRPCError({ code: "CONFLICT", message: s.status === "pending" ? "This story is already waiting for review" : "This story is already published" });
    const [full] = await rows<{ title: string; body: string; coverImage: string | null }>(ctx.db, sql`select title, body, cover_image as "coverImage" from stories where id = ${input.id}`);
    if (plainText(full.body).length < STORY_LIMITS.minBody) throw new TRPCError({ code: "BAD_REQUEST", message: `Write a bit more first: at least ${STORY_LIMITS.minBody} characters.` });
    if (!full.coverImage) throw new TRPCError({ code: "BAD_REQUEST", message: "Add a cover photo before submitting" });
    if (access.isStaff) {
      await ctx.db.execute(sql`update stories set status = 'published', published_at = coalesce(published_at, now()), submitted_at = now(), reviewed_by = ${ctx.user.id}, reviewed_at = now(), review_note = null, updated_at = now(),
        excerpt = coalesce(nullif(excerpt, ''), ${autoExcerpt(full.body)}) where id = ${input.id}`);
      await ctx.db.insert(schema.adminAuditLog).values({ actorId: ctx.user.id, action: "story.published", targetType: "story", targetId: String(input.id), detail: { name: full.title } });
      return { status: "published" as const };
    }
    await ctx.db.execute(sql`update stories set status = 'pending', submitted_at = now(), review_note = null, updated_at = now(), excerpt = coalesce(nullif(excerpt, ''), ${autoExcerpt(full.body)}) where id = ${input.id}`);
    return { status: "pending" as const };
  }),
  remove: protectedProcedure.input(z.object({ id: z.number().int() })).mutation(async ({ ctx, input }) => {
    const access = await requireWriter(ctx.db, ctx.user.id);
    const s = await ownStory(ctx.db, input.id, ctx.user.id, access.isStaff);
    if (s.status === "published") await ctx.db.execute(sql`update stories set status = 'archived', updated_at = now() where id = ${input.id}`);
    else await ctx.db.execute(sql`delete from stories where id = ${input.id}`);
    return { ok: true };
  }),
  uploadImage: protectedProcedure.input(z.object({ dataUrl: z.string().max(4_500_000) })).mutation(async ({ ctx, input }) => {
    await requireWriter(ctx.db, ctx.user.id);
    return { url: await uploadStoryImage(ctx.user.id, input.dataUrl) };
  }),
  searchProducts: protectedProcedure.input(z.object({ q: z.string().trim().max(80).default("") })).query(async ({ ctx, input }) => {
    await requireWriter(ctx.db, ctx.user.id);
    const like = `%${input.q.replace(/[%_\\]/g, "\\$&")}%`;
    return rows<{ id: number; name: string; image: string; price: string; mine: boolean }>(ctx.db, sql`
      select p.id, p.name, p.image, p.price, p.vendor_id = ${ctx.user.id} as "mine" from products p
      where ${VISIBLE} and (${input.q} = '' or p.name ilike ${like}) order by (p.vendor_id = ${ctx.user.id}) desc nulls last, p.featured desc, p.created_at desc limit 12`);
  }),

  // ── Admin ──────────────────────────────────────────────────────────────────
  adminList: protectedProcedure.input(z.object({ status: z.enum(["pending", "published", "rejected", "archived", "all"]).default("pending") })).query(async ({ ctx, input }) => {
    requireAdmin(ctx.user as Viewer);
    const status = input.status === "all" ? sql`and s.status <> 'draft'` : sql`and s.status = ${input.status}`;
    return rows<Card & { status: string; reviewNote: string | null; submittedAt: Date | null; authorPhone: string | null }>(ctx.db, sql`
      select ${cardCols}, s.status, s.review_note as "reviewNote", s.submitted_at as "submittedAt", a.phone as "authorPhone"
      from stories s join profiles a on a.id = s.author_id where true ${status}
      order by case s.status when 'pending' then 0 else 1 end, coalesce(s.submitted_at, s.updated_at) desc limit 200`);
  }),
  review: protectedProcedure.input(z.object({ id: z.number().int(), decision: z.enum(["publish", "reject", "unpublish", "feature", "unfeature"]), note: z.string().trim().max(500).optional() })).mutation(async ({ ctx, input }) => {
    requireAdmin(ctx.user as Viewer);
    const [s] = await rows<{ status: string; authorId: string; title: string; slug: string }>(ctx.db, sql`select status, author_id as "authorId", title, slug from stories where id = ${input.id}`);
    if (!s) throw new TRPCError({ code: "NOT_FOUND", message: "Story not found" });
    const allowed: Record<typeof input.decision, string[]> = { publish: ["pending", "rejected", "archived"], reject: ["pending"], unpublish: ["published"], feature: ["published"], unfeature: ["published"] };
    if (!allowed[input.decision].includes(s.status)) throw new TRPCError({ code: "CONFLICT", message: `Can't ${input.decision} a ${s.status} story` });
    if (input.decision === "reject" && !input.note) throw new TRPCError({ code: "BAD_REQUEST", message: "Tell the writer what to change" });
    const q = {
      publish: sql`status = 'published', published_at = coalesce(published_at, now()), review_note = null`,
      reject: sql`status = 'rejected', review_note = ${input.note ?? null}`,
      unpublish: sql`status = 'archived', featured = false, review_note = ${input.note ?? null}`,
      feature: sql`featured = true`,
      unfeature: sql`featured = false`,
    }[input.decision];
    await ctx.db.execute(sql`update stories set ${q}, reviewed_by = ${ctx.user.id}, reviewed_at = now() where id = ${input.id}`);
    const notice = {
      publish: ["Your story is live", `“${s.title}” is now published on PEZA Stories. Share it on WhatsApp!`],
      reject: ["Your story needs changes", `“${s.title}” wasn't published yet: ${input.note}`],
      unpublish: ["Your story was taken down", `“${s.title}” is no longer public.${input.note ? ` ${input.note}` : ""}`],
      feature: ["Your story is featured", `“${s.title}” is now featured at the top of PEZA Stories.`],
      unfeature: null,
    }[input.decision];
    if (notice) await ctx.db.insert(schema.notifications).values({ userId: s.authorId, type: "story", title: notice[0], message: notice[1] });
    await ctx.db.insert(schema.adminAuditLog).values({ actorId: ctx.user.id, action: `story.${input.decision}`, targetType: "story", targetId: String(input.id), detail: { name: s.title, note: input.note || null } });
    return { ok: true };
  }),
});
