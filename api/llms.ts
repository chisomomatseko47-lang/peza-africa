import { sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { CATEGORIES, llmsTxt } from "../server/lib/seo.js";

export const config = { runtime: "nodejs" };

export async function GET(): Promise<Response> {
  let categories = Object.entries(CATEGORIES).map(([slug, name]) => ({ slug, name }));
  try {
    // Only categories that have real products for sale.
    const rows = (await db.execute(sql`select distinct c.slug, c.name, c.sort_order from categories c join products p on p.category_slug = c.slug
      where c.is_active and p.is_active and p.stock > 0 and coalesce(p.slug, '') not like 'demo-%' order by c.sort_order`)) as unknown as { slug: string; name: string }[];
    if (rows.length) categories = rows.map((r) => ({ slug: r.slug, name: CATEGORIES[r.slug] ?? r.name }));
  } catch { /* fall back to the fixed list */ }
  return new Response(llmsTxt(categories), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, s-maxage=3600" } });
}
