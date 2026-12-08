import { and, eq, gt } from "drizzle-orm";
import { db, schema } from "../db/index.js";
import { CATEGORIES, CITIES, PUBLIC_PAGES, SITE, isDemo, ogImage } from "../server/lib/seo.js";

export const config = { runtime: "nodejs" };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function GET(): Promise<Response> {
  const products = await db.select({ id: schema.products.id, slug: schema.products.slug, image: schema.products.image, name: schema.products.name })
    .from(schema.products).where(and(gt(schema.products.stock, 0), eq(schema.products.isActive, true))).limit(45000);
  const stories = await db.select({ slug: schema.stories.slug, updatedAt: schema.stories.updatedAt }).from(schema.stories).where(eq(schema.stories.status, "published")).limit(5000);
  const url = (path: string, extra = "") => `<url><loc>${esc(`${SITE}/${path}`)}</loc>${extra}</url>`;
  const entries = [
    ...["", ...Object.keys({ ...CATEGORIES, ...CITIES, ...PUBLIC_PAGES })].map((p) => url(p)),
    // Products have no reliable "last changed" date, so no <lastmod> rather than a made-up one.
    ...products.filter((p) => !isDemo(p)).map((p) => url(`product/${p.id}`, `<image:image><image:loc>${esc(ogImage(p.image))}</image:loc></image:image>`)),
    ...stories.map((s) => url(`stories/${s.slug}`, `<lastmod>${new Date(s.updatedAt).toISOString()}</lastmod>`)),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${entries.join("\n")}\n</urlset>`;
  return new Response(xml, { headers: { "content-type": "application/xml", "cache-control": "public, s-maxage=3600" } });
}
