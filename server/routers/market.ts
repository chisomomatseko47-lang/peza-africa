import { z } from "zod";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { router, publicProcedure, protectedProcedure } from "../trpc.js";
import { schema } from "../../db/index.js";
import { syncMarketPrices } from "../lib/marketPrices.js";

export const marketRouter = router({
  // Rows without a source are sample data and are never shown as real prices.
  list: publicProcedure
    .input(z.object({ category: z.string().optional() }).optional())
    .query(({ ctx, input }) => ctx.db.select().from(schema.marketPrices)
      .where(and(isNotNull(schema.marketPrices.source), input?.category ? eq(schema.marketPrices.category, input.category) : undefined))
      .orderBy(asc(schema.marketPrices.id))),

  // Runs daily from /api/cron/market-prices; admins can also refresh on demand.
  sync: protectedProcedure.mutation(async ({ ctx }) => {
    if (ctx.user.role !== "admin") return { success: false, updated: 0, message: "Admin account required" };
    const { updated, errors } = await syncMarketPrices();
    return { success: errors.length === 0, updated, message: errors.join("; ") || undefined };
  }),
});
