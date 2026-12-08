import { z } from "zod";
import { router, publicProcedure } from "../trpc.js";
import { schema } from "../../db/index.js";
import { and, asc, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { visibleProduct } from "../lib/catalog.js";

export const productRouter = router({
  list: publicProcedure
    .input(
      z.object({
        category: z.string().optional(),
        search: z.string().optional(),
        sort: z.enum(["newest", "price-asc", "price-desc", "rating"]).default("newest"),
        // Optional pagination — defaults preserve today's behavior for any
        // caller that doesn't pass these, just with a sane upper bound
        // instead of an unbounded "return the whole catalog" query.
        limit: z.number().int().min(1).max(200).default(100),
        offset: z.number().int().min(0).default(0),
      }),
    )
    .query(async ({ ctx, input }) => {
      const conditions: (SQL | undefined)[] = [visibleProduct];
      if (input.category) {
        // A parent category (e.g. "beauty") also lists the products filed under its
        // sub-categories (e.g. "mens-perfume"), so shoppers browsing the parent see everything.
        const [parent] = await ctx.db
          .select({ id: schema.categories.id })
          .from(schema.categories)
          .where(eq(schema.categories.slug, input.category))
          .limit(1);
        const children = parent
          ? await ctx.db
              .select({ slug: schema.categories.slug })
              .from(schema.categories)
              .where(eq(schema.categories.parentId, parent.id))
          : [];
        const slugs = [input.category, ...children.map((c) => c.slug)];
        conditions.push(inArray(schema.products.categorySlug, slugs));
      }
      if (input.search) {
        conditions.push(
          or(
            ilike(schema.products.name, `%${input.search}%`),
            ilike(schema.products.description, `%${input.search}%`),
          ),
        );
      }

      const orderBy =
        input.sort === "price-asc"
          ? asc(schema.products.price)
          : input.sort === "price-desc"
            ? desc(schema.products.price)
            : input.sort === "rating"
              ? desc(schema.products.rating)
              : desc(schema.products.createdAt);

      return ctx.db
        .select()
        .from(schema.products)
        .where(and(...conditions))
        .orderBy(orderBy)
        .limit(input.limit)
        .offset(input.offset);
    }),

  byId: publicProcedure.input(z.object({ id: z.number() })).query(async ({ ctx, input }) => {
    const [product] = await ctx.db
      .select()
      .from(schema.products)
      .where(and(eq(schema.products.id, input.id), visibleProduct))
      .limit(1);
    return product ?? null;
  }),

  featured: publicProcedure.query(({ ctx }) => {
    return ctx.db
      .select()
      .from(schema.products)
      .where(and(eq(schema.products.featured, true), visibleProduct))
      .orderBy(desc(schema.products.createdAt))
      .limit(20);
  }),

  deals: publicProcedure.query(({ ctx }) => {
    return ctx.db
      .select()
      .from(schema.products)
      .where(and(eq(schema.products.isDeal, true), visibleProduct))
      .orderBy(desc(schema.products.createdAt))
      .limit(20);
  }),
});
