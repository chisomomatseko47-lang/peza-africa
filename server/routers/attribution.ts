import { z } from "zod";
import { sql } from "drizzle-orm";
import { router, protectedProcedure } from "../trpc.js";
import { isMissingTable, rows } from "../seo/db.js";

export const attributionRouter = router({
  /** Ties a just-placed web order to the visit it came from. Best effort; never fails checkout. */
  linkOrder: protectedProcedure.input(z.object({ orderId: z.number().int().positive(), sessionId: z.string().uuid() })).mutation(async ({ ctx, input }) => {
    try {
      const [order] = await rows<{ id: number; total: number }>(ctx.db, sql`select id, total::float8 as total from orders where id = ${input.orderId} and user_id = ${ctx.user.id}`);
      if (!order) return { linked: false };
      const [session] = await rows<{ id: string }>(ctx.db, sql`update attribution_sessions set profile_id = ${ctx.user.id}, last_seen_at = now() where id = ${input.sessionId} returning id`);
      if (!session) return { linked: false };
      const inserted = await rows<{ order_id: number }>(ctx.db, sql`insert into order_attribution (order_id, session_id, method) values (${order.id}, ${session.id}, 'checkout') on conflict do nothing returning order_id`);
      if (inserted.length) await ctx.db.execute(sql`insert into attribution_events (session_id, type, order_id, value) values (${session.id}, 'purchase', ${order.id}, ${order.total})`);
      return { linked: inserted.length > 0 };
    } catch (e) {
      if (!isMissingTable(e)) console.error("[attribution] linkOrder failed:", e instanceof Error ? e.message : e);
      return { linked: false };
    }
  }),
});
