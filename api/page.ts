import { and, eq, sql, type SQL } from "drizzle-orm";
import { db, schema } from "../db/index.js";
import {
  CATEGORIES, applyOverride, returnsBody, employerSeoPage, injectBody, injectHead, listingBody, opportunityPage, productBody, productPage, renderBody, renderHead, simpleBody, staticPage, storyPage,
  type BodyContent, type SeoOpportunity, type SeoOverride,
} from "../server/lib/seo.js";
import { rows } from "../server/lib/sql.js";
import { FROM, LIVE } from "../server/lib/opportunities.js";
import { autoExcerpt } from "../shared/stories.js";
import { isMissingTable } from "../server/seo/db.js";

export const config = { runtime: "nodejs" };
let shell: string | undefined; // index.html, kept for the life of this deployment

type Row = { id: number; name: string; price: string };
const REAL = sql`is_active and stock > 0 and coalesce(slug, '') not like 'demo-%'`;

/** Body content is a bonus: if its queries fail the page still renders with the right head. */
async function optional<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try { return await fn(); } catch (e) {
    if (!isMissingTable(e)) console.error("[page] optional query failed:", e instanceof Error ? e.name : e);
    return fallback;
  }
}
const list = (q: SQL) => optional(async () => (await db.execute(q)) as unknown as Row[], [] as Row[]);

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = (url.searchParams.get("path") ?? url.pathname).replace(/^\/+|\/+$/g, "");
  if (!shell) {
    const res = await fetch(new URL("/index.html", url), { headers: { cookie: req.headers.get("cookie") ?? "" } }); // cookie: previews are sign-in protected
    if (!res.ok) return new Response("Temporarily unavailable", { status: 503 });
    shell = await res.text();
  }
  // /shop?cat=fashion is the same page as /fashion.
  const cat = url.searchParams.get("cat") ?? "";
  const listing = path === "shop" && CATEGORIES[cat] ? cat : path;
  let page = staticPage(listing);
  let body: BodyContent | null = null;
  const id = Number(path.match(/^product\/(\d{1,9})$/)?.[1]);
  if (id) {
    try {
      const [product] = await db.select().from(schema.products).where(eq(schema.products.id, id)).limit(1);
      if (product) {
        const override = await optional(async () => ((await db.execute(sql`select title, meta_description, h1, image_alt from seo_product_overrides where product_id = ${id}`)) as unknown as SeoOverride[])[0] ?? null, null);
        page = applyOverride(productPage(product), override);
        const related = await list(sql`select id, name, price from products where ${REAL} and id <> ${id} and category_slug = ${product.categorySlug} order by featured desc, id desc limit 8`);
        body = productBody(product, related, override);
      }
    } catch (e) {
      // The shop still opens, and 503 tells Google to come back rather than drop the page.
      console.error("[page] product lookup failed:", e instanceof Error ? e.name : e);
      return new Response(shell, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    }
  }
  const storySlug = path.match(/^stories\/([a-z0-9-]{1,120})$/)?.[1];
  if (storySlug && storySlug !== "mine" && storySlug !== "write") {
    try {
      const [row] = await db.select({ story: schema.stories, author: schema.profiles.businessName, authorName: schema.profiles.name }).from(schema.stories)
        .innerJoin(schema.profiles, eq(schema.profiles.id, schema.stories.authorId))
        .where(and(eq(schema.stories.slug, storySlug), eq(schema.stories.status, "published"))).limit(1);
      page = row ? storyPage({ ...row.story, author: row.author || row.authorName || "Peza" }, autoExcerpt(row.story.body, 150)) : { ...page, status: 404, title: "Story not found | Peza", description: "This story does not exist.", noindex: true };
      if (row) body = { h1: row.story.title, intro: row.story.excerpt || autoExcerpt(row.story.body, 300), breadcrumbs: [{ href: "/", text: "Home" }, { href: "/stories", text: "PEZA Stories" }] };
    } catch (e) {
      console.error("[page] story lookup failed:", e instanceof Error ? e.name : e);
      return new Response(shell, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    }
  }
  // PEZA Opportunities: a live listing, or an employer's public page.
  const oppSlug = path.match(/^opportunities\/o\/([a-z0-9-]{1,140})$/)?.[1];
  const employerSlug = path.match(/^opportunities\/employer\/([a-z0-9-]{1,140})$/)?.[1];
  if (oppSlug || employerSlug) {
    try {
      if (oppSlug) {
        const [o] = await rows<SeoOpportunity>(db, sql`select o.slug, o.title, o.department, o.organisation_name as "organisationName", o.summary, o.description, o.employment_type as "employmentType",
          o.work_mode as "workMode", o.province, o.town, o.nationwide, o.salary_min as "salaryMin", o.salary_max as "salaryMax", o.salary_period as "salaryPeriod", o.deadline::text as deadline,
          o.published_at as "publishedAt", e.website ${FROM} where o.slug = ${oppSlug} and ${LIVE} limit 1`);
        page = o ? opportunityPage(o) : { ...page, status: 404, title: "Opportunity not found | Peza", description: "This listing has closed or does not exist.", noindex: true };
      } else {
        const [e] = await rows<{ slug: string; name: string; description: string | null; town: string | null; province: string | null; live: number }>(db, sql`select e.slug, e.name, e.description, e.town, e.province,
          (select count(*)::int from opportunities o where o.employer_id = e.id and ${LIVE}) as live from employers e where e.slug = ${employerSlug} and e.verification_status <> 'suspended' limit 1`);
        page = e ? employerSeoPage(e) : { ...page, status: 404, title: "Employer not found | Peza", description: "This employer page does not exist.", noindex: true };
      }
    } catch (e) {
      console.error("[page] opportunity lookup failed:", e instanceof Error ? e.name : e);
      return new Response(shell, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    }
  }
  if (!body && page.status === 200 && !page.noindex) {
    // "/" never reaches this function: Vercel serves dist/index.html for it directly (see docs/SEO_ENGINE.md).
    if (CATEGORIES[listing]) body = listingBody(listing, await list(sql`select id, name, price from products where ${REAL} and category_slug = ${listing} order by featured desc, id desc limit 48`));
    else if (listing === "returns") body = returnsBody();
    else if (listing === "stories") {
      const stories = await optional(async () => (await db.execute(sql`select slug, title from stories where status = 'published' order by published_at desc nulls last limit 20`)) as unknown as { slug: string; title: string }[], []);
      body = { ...simpleBody(page), sections: [{ heading: "Latest stories", links: stories.map((s) => ({ href: `/stories/${s.slug}`, text: s.title })) }] };
    } else body = simpleBody(page);
  }
  const html = injectHead(shell, renderHead(page));
  return new Response(body ? injectBody(html, renderBody(body)) : html, {
    status: page.status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=600, stale-while-revalidate=86400" },
  });
}
