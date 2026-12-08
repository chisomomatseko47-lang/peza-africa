import { formatK } from "../../src/lib/money.js";
import { CHANGE_OF_MIND_DAYS, RETURN_POLICY, RETURN_POLICY_SUMMARY } from "../../shared/returnPolicy.js";
import { SHIPPING_FEE_K, isPaymentMethodEnabled } from "../../shared/payments.js";
import { SEO_CATEGORIES } from "../../shared/seoCategories.js";
import { DEPARTMENTS, type Department } from "../../shared/opportunities.js";

export const SITE = "https://shop.peza.africa";
export const CATEGORIES: Record<string, string> = SEO_CATEGORIES;
// Add a city only when its page has its own content (see section 1).
export const CITIES: Record<string, string> = {};
export const PUBLIC_PAGES: Record<string, string> = {
  shop: "Shop All Products", "market-prices": "Market Prices in Zambia Today",
  suppliers: "Suppliers", shipping: "Delivery Costs in Zambia", about: "About Us", returns: "Returns and Refunds Policy", stories: "PEZA Stories: Zambian Business Tips & Buying Guides",
};
const PRIVATE_PAGES = new Set(["cart", "orders", "wallet", "chat", "profile", "vendor", "settings", "language", "notifications", "login", "track", "rider", "admin", "chilimba"]);
const PRIVATE_STORY_PAGES = new Set(["stories/mine", "stories/write"]);

export interface SeoProduct { id: number; name: string; slug: string | null; price: string | number; image: string; stock: number; categorySlug: string | null; vendor: string }
export interface Page { status: number; title: string; description: string; path: string; ogTitle?: string; ogDescription?: string; image?: string; noindex?: boolean; jsonLd?: object[]; ogType?: "website" | "article" }

/** Changes by itself when Airtel Money and MTN MoMo are switched on in shared/payments.ts. */
export function payText(): string {
  const mobile = [isPaymentMethodEnabled("AIRTEL") && "Airtel Money", isPaymentMethodEnabled("MTN") && "MTN MoMo"].filter(Boolean);
  return mobile.length ? `Pay with ${mobile.join(" or ")}` : "Pay cash on delivery";
}
/** The first option that fits; the last one is cut if none do. */
function fit(max: number, ...options: string[]): string {
  const last = options[options.length - 1];
  return options.find((o) => o.length <= max) ?? `${last.slice(0, max - 1).trimEnd()}…`;
}
const title = (...o: string[]) => fit(59, ...o);
const description = (...o: string[]) => fit(154, ...o);

export const isDemo = (p: Pick<SeoProduct, "slug">) => !!p.slug?.startsWith("demo-");

/** 1200 x 630 JPEG for link previews. */
export function ogImage(url: string): string {
  const u = new URL(url, SITE);
  if (u.hostname === "images.unsplash.com") u.search = "?w=1200&h=630&fit=crop&fm=jpg&q=70";
  return u.href;
}

const breadcrumbs = (...items: [string, string][]) => ({
  "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + path })),
});

export function productPage(p: SeoProduct): Page {
  const price = formatK(p.price), path = `/product/${p.id}`, inStock = p.stock > 0, stock = inStock ? "In stock" : "Out of stock";
  const category = p.categorySlug ? CATEGORIES[p.categorySlug] : undefined;
  return {
    status: 200, path, noindex: isDemo(p), image: ogImage(p.image),
    title: title(`${p.name} Price in Zambia: ${price} | Peza`, `${p.name} Price in Zambia: ${price}`, `${p.name}: ${price} | Peza`, `${price} ${p.name}`),
    description: description(`Buy ${p.name} in Zambia for ${price}. ${stock}. ${payText()}. Order online or on WhatsApp, no app needed.`, `${p.name}, ${price}. ${stock}. ${payText()}.`),
    ogTitle: title(`${p.name} – ${price}`, `${price} – ${p.name}`),
    ogDescription: `${stock}. ${payText()}. Tap to order.`,
    jsonLd: [
      {
        "@context": "https://schema.org", "@type": "Product", name: p.name, image: [ogImage(p.image)], sku: String(p.id),
        offers: {
          "@type": "Offer", url: SITE + path, price: Number(p.price).toFixed(2), priceCurrency: "ZMW",
          availability: `https://schema.org/${inStock ? "InStock" : "OutOfStock"}`,
          seller: { "@type": "Organization", name: p.vendor },
          shippingDetails: {
            "@type": "OfferShippingDetails",
            shippingRate: { "@type": "MonetaryAmount", value: SHIPPING_FEE_K, currency: "ZMW" },
            shippingDestination: { "@type": "DefinedRegion", addressCountry: "ZM" },
          },
          // Mirrors the published policy at /returns (shared/returnPolicy.ts): change-of-mind returns
          // within CHANGE_OF_MIND_DAYS at the customer's cost, faulty items returned free.
          hasMerchantReturnPolicy: {
            "@type": "MerchantReturnPolicy", applicableCountry: "ZM", merchantReturnLink: `${SITE}/returns`,
            returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow", merchantReturnDays: CHANGE_OF_MIND_DAYS,
            returnFees: "https://schema.org/ReturnFeesCustomerResponsibility",
            itemDefectReturnFees: "https://schema.org/FreeReturn",
            refundType: "https://schema.org/FullRefund",
          },
        },
      },
      breadcrumbs(["Home", "/"], ...(category ? [[category, `/${p.categorySlug}`] as [string, string]] : []), [p.name, path]),
    ],
  };
}

// PEZA Opportunities. Listing and employer pages are filled in from the database in api/page.ts.
const OPP_TITLES: Record<Department, [string, string]> = {
  jobs: ["Jobs in Zambia", "Find full-time, part-time and contract jobs across all 10 provinces of Zambia. Free to apply, never pay a fee."],
  gigs: ["Gigs & Side Hustles in Zambia", "Casual work, short tasks and extra income near you in Zambia. Every gig is checked by a person."],
  internships: ["Internships & Graduate Jobs in Zambia", "Attachments, graduate trainee and school-leaver programmes across Zambia. Free to apply."],
  learning: ["Scholarships, Courses & TEVET in Zambia", "Scholarships, bursaries, TEVET and free courses in Zambia, with costs shown clearly."],
  business: ["Business Grants, Loans & Tenders in Zambia", "Grants, loans, tenders and accelerators for Zambian businesses. Grants and loans are clearly labelled."],
};
const OPP_PUBLIC: Record<string, [string, string]> = {
  "": ["Jobs, Gigs, Internships & Training in Zambia", "Find work, skills and income across Zambia: jobs, gigs, internships, scholarships and business funding. Free, with checked listings."],
  career: ["Free CV Builder & Interview Tips", "Build a free CV, prepare for interviews and get career guidance for Zambian job seekers."],
  safety: ["How to Spot a Fake Job in Zambia", "Scam signs to watch for: genuine employers never ask you to pay. Learn what PEZA's badges mean."],
  assistant: ["Careers Assistant", "Describe yourself in your own words and get matched to real opportunities listed on PEZA."],
};
const OPP_PRIVATE = new Set(["applications", "profile", "cv", "post-gig", "employers"]);

/** The /opportunities/... pages that need no database lookup. Null if the path isn't one. */
export function opportunitiesPage(path: string): Page | null {
  if (path === "jobs") path = "opportunities/jobs"; // old Find Work link; the app redirects there
  if (path !== "opportunities" && !path.startsWith("opportunities/")) return null;
  const rest = path.slice("opportunities".length).replace(/^\//, "");
  const first = rest.split("/")[0];
  const base = { status: 200, path: `/${path}` };
  if (OPP_PUBLIC[rest]) {
    const [t, d] = OPP_PUBLIC[rest];
    return { ...base, title: title(`${t} | Peza`, t), description: description(d), jsonLd: [breadcrumbs(["Home", "/"], ["Opportunities", "/opportunities"], ...(rest ? [[t, base.path] as [string, string]] : []))] };
  }
  if (rest in DEPARTMENTS) {
    const [t, d] = OPP_TITLES[rest as Department];
    return { ...base, title: title(`${t} | Peza`, t), description: description(d), jsonLd: [breadcrumbs(["Home", "/"], ["Opportunities", "/opportunities"], [DEPARTMENTS[rest as Department].label, base.path])] };
  }
  if (OPP_PRIVATE.has(first)) return { ...base, title: "PEZA Opportunities", description: "Your PEZA Opportunities account.", noindex: true };
  return { ...base, status: 404, title: "Page not found | Peza", description: "This page does not exist.", noindex: true };
}

export interface SeoOpportunity {
  slug: string; title: string; department: string; organisationName: string; summary: string | null; description: string; employmentType: string | null; workMode: string;
  province: string | null; town: string | null; nationwide: boolean; salaryMin: number | null; salaryMax: number | null; salaryPeriod: string | null; deadline: string | null; publishedAt: Date | null; website: string | null;
}
const EMPLOYMENT: Record<string, string> = { full_time: "FULL_TIME", part_time: "PART_TIME", contract: "CONTRACTOR", temporary: "TEMPORARY", casual: "PER_DIEM", internship: "INTERN", attachment: "INTERN", apprenticeship: "INTERN", volunteer: "VOLUNTEER" };
const PAY_UNIT: Record<string, string> = { hour: "HOUR", day: "DAY", week: "WEEK", month: "MONTH", year: "YEAR" };

/** A live listing. Jobs, gigs and internships also carry schema.org JobPosting so they can appear in Google's job search. */
export function opportunityPage(o: SeoOpportunity): Page {
  const path = `/opportunities/o/${o.slug}`;
  const place = o.workMode === "remote" ? "Remote" : o.nationwide ? "Zambia" : [o.town, o.province].filter(Boolean).join(", ") || "Zambia";
  const text = (o.summary || o.description).replace(/\s+/g, " ").trim();
  const dept = DEPARTMENTS[o.department as Department];
  const isJob = o.department === "jobs" || o.department === "gigs" || o.department === "internships";
  const ld: object[] = [breadcrumbs(["Home", "/"], ["Opportunities", "/opportunities"], [dept?.label ?? "Opportunities", `/opportunities/${o.department}`], [o.title, path])];
  if (isJob) ld.unshift({
    "@context": "https://schema.org", "@type": "JobPosting", title: o.title, description: o.description,
    datePosted: (o.publishedAt ? new Date(o.publishedAt) : new Date()).toISOString().slice(0, 10),
    ...(o.deadline && { validThrough: `${o.deadline}T23:59:59+02:00` }),
    ...(o.employmentType && EMPLOYMENT[o.employmentType] && { employmentType: EMPLOYMENT[o.employmentType] }),
    hiringOrganization: { "@type": "Organization", name: o.organisationName, ...(o.website && { sameAs: o.website }) },
    ...(o.workMode === "remote"
      ? { jobLocationType: "TELECOMMUTE", applicantLocationRequirements: { "@type": "Country", name: "Zambia" } }
      : { jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressCountry: "ZM", ...(o.town && { addressLocality: o.town }), ...(o.province && { addressRegion: o.province }) } } }),
    ...(o.salaryMin != null && o.salaryPeriod && PAY_UNIT[o.salaryPeriod] && { baseSalary: { "@type": "MonetaryAmount", currency: "ZMW",
      value: { "@type": "QuantitativeValue", unitText: PAY_UNIT[o.salaryPeriod], ...(o.salaryMax != null && o.salaryMax !== o.salaryMin ? { minValue: o.salaryMin, maxValue: o.salaryMax } : { value: o.salaryMin }) } } }),
    directApply: false,
  });
  return {
    status: 200, path, ogType: "website",
    title: title(`${o.title} at ${o.organisationName}, ${place} | Peza`, `${o.title} at ${o.organisationName} | Peza`, `${o.title} | Peza`, o.title),
    description: description(`${o.organisationName}, ${place}. ${text}`),
    ogTitle: title(`${o.title} – ${o.organisationName}`, o.title),
    ogDescription: description(`${place}${o.deadline ? `. Closes ${o.deadline}` : ""}. Free to apply on PEZA.`),
    jsonLd: ld,
  };
}

export function employerSeoPage(e: { slug: string; name: string; description: string | null; town: string | null; province: string | null; live: number }): Page {
  const path = `/opportunities/employer/${e.slug}`;
  const where = [e.town, e.province].filter(Boolean).join(", ");
  return { status: 200, path, title: title(`${e.name} Jobs & Opportunities | Peza`, `${e.name} | Peza`),
    description: description(`${e.live} open ${e.live === 1 ? "opportunity" : "opportunities"} from ${e.name}${where ? ` in ${where}` : ""}. ${(e.description ?? "").replace(/\s+/g, " ")}`.trim()),
    jsonLd: [breadcrumbs(["Home", "/"], ["Opportunities", "/opportunities"], [e.name, path])] };
}

/** Every page except the homepage and products. */
export function staticPage(path: string): Page {
  const opp = opportunitiesPage(path);
  if (opp) return opp;
  const slug = path.split("/")[0];
  const base = { status: 200, path: `/${path}` };
  if (path === slug && CATEGORIES[slug]) {
    const name = CATEGORIES[slug];
    return { ...base, title: title(`${name} Prices in Zambia | Shop Online | Peza`), jsonLd: [breadcrumbs(["Home", "/"], [name, `/${slug}`])],
      description: description(`Compare ${name.toLowerCase()} prices in Kwacha from local sellers in Zambia. ${payText()}. Order online or on WhatsApp.`) };
  }
  if (path === slug && CITIES[slug]) {
    const city = CITIES[slug];
    return { ...base, title: title(`Online Shopping in ${city}, Zambia | Peza`), jsonLd: [breadcrumbs(["Home", "/"], [city, `/${slug}`])],
      description: description(`Shop phones, fashion, groceries and more in ${city}. ${payText()}. Order online or on WhatsApp, no app needed.`) };
  }
  if (PUBLIC_PAGES[path]) return { ...base, title: title(`${PUBLIC_PAGES[path]} | Peza`), description: description(`${PUBLIC_PAGES[path]}. Peza is Zambia's online marketplace, with prices in Kwacha from local sellers.`) };
  if (PRIVATE_STORY_PAGES.has(path) || path.startsWith("stories/write/")) return { ...base, title: "PEZA Stories", description: "Write for PEZA Stories.", noindex: true };
  if (PRIVATE_PAGES.has(slug)) return { ...base, title: "Peza Shop", description: "Peza, Zambia's online marketplace.", noindex: true };
  return { ...base, status: 404, title: "Page not found | Peza", description: "This page does not exist.", noindex: true };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface SeoStory { slug: string; title: string; excerpt: string | null; coverImage: string | null; body: string; author: string; publishedAt: Date | null; updatedAt: Date }

export function storyPage(s: SeoStory, summary: string): Page {
  const path = `/stories/${s.slug}`;
  return {
    status: 200, path, image: s.coverImage ? ogImage(s.coverImage) : undefined, ogType: "article",
    title: title(`${s.title} | PEZA Stories`, s.title),
    description: description(s.excerpt || summary),
    ogTitle: title(s.title),
    jsonLd: [
      {
        "@context": "https://schema.org", "@type": "Article", headline: s.title.slice(0, 110), description: s.excerpt || summary,
        ...(s.coverImage && { image: [ogImage(s.coverImage)] }),
        author: { "@type": "Organization", name: s.author }, publisher: { "@type": "Organization", name: "Peza", logo: { "@type": "ImageObject", url: `${SITE}/peza-icon.png` } },
        ...(s.publishedAt && { datePublished: new Date(s.publishedAt).toISOString() }), dateModified: new Date(s.updatedAt).toISOString(),
        mainEntityOfPage: SITE + path,
      },
      breadcrumbs(["Home", "/"], ["PEZA Stories", "/stories"], [s.title, path]),
    ],
  };
}

export function renderHead(p: Page): string {
  const url = SITE + p.path, image = p.image ?? `${SITE}/og-home.jpg`;
  const meta = (key: "name" | "property", name: string, content: string) => `<meta ${key}="${name}" content="${esc(content)}" />`;
  return [
    `<title>${esc(p.title)}</title>`,
    meta("name", "description", p.description),
    p.noindex ? meta("name", "robots", "noindex") : `<link rel="canonical" href="${esc(url)}" />`,
    meta("property", "og:type", p.ogType ?? "website"), meta("property", "og:site_name", "Peza"), meta("property", "og:locale", "en_GB"),
    meta("property", "og:url", url), meta("property", "og:title", p.ogTitle ?? p.title), meta("property", "og:description", p.ogDescription ?? p.description),
    meta("property", "og:image", image), meta("property", "og:image:width", "1200"), meta("property", "og:image:height", "630"),
    meta("name", "twitter:card", "summary_large_image"),
    ...(p.jsonLd ?? []).map((d) => `<script type="application/ld+json">${JSON.stringify(d).replace(/</g, "\\u003c")}</script>`),
  ].join("\n");
}

/** Swap the homepage tags in the built index.html for this page's own. */
export function injectHead(html: string, head: string): string {
  return html
    .replace(/<title>[\s\S]*?<\/title>|<meta (?:name="(?:description|keywords|robots|twitter:[^"]*)"|property="og:[^"]*")[^>]*>|<link rel="canonical"[^>]*>|<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "")
    .replace("</head>", () => `${head}\n</head>`);
}

// ------------------------------------------------------------ server-rendered body
// Crawlers that don't run JavaScript (Bing, AI assistants, link previews) and Google's
// first pass get real content and <a href> links. React replaces it on mount.

export interface BodyLink { href: string; text: string; note?: string }
export interface BodyContent { h1: string; intro?: string; facts?: string[]; description?: string | null; image?: { src: string; alt: string }; breadcrumbs?: BodyLink[]; sections?: { heading: string; links: BodyLink[] }[]; text?: { heading: string; paragraphs: string[] }[] }

const navLinks = (): BodyLink[] => [{ href: "/", text: "Home" }, ...Object.entries(CATEGORIES).map(([slug, name]) => ({ href: `/${slug}`, text: name })), { href: "/stories", text: "PEZA Stories" }, { href: "/shipping", text: "Delivery costs" }, { href: "/returns", text: "Returns and refunds" }, { href: "/about", text: "About Peza" }];

export function renderBody(c: BodyContent): string {
  const a = (l: BodyLink) => `<a href="${esc(l.href)}">${esc(l.text)}</a>${l.note ? ` <span>${esc(l.note)}</span>` : ""}`;
  const list = (links: BodyLink[]) => `<ul>${links.map((l) => `<li>${a(l)}</li>`).join("")}</ul>`;
  return [
    `<div data-ssr="1" style="max-width:960px;margin:0 auto;padding:16px;font-family:system-ui,sans-serif;color:#3E2723;line-height:1.5">`,
    c.breadcrumbs?.length ? `<nav aria-label="Breadcrumb">${c.breadcrumbs.map(a).join(" › ")}</nav>` : "",
    `<h1>${esc(c.h1)}</h1>`,
    c.image ? `<img src="${esc(c.image.src)}" alt="${esc(c.image.alt)}" width="600" height="600" style="max-width:100%;height:auto" loading="eager" />` : "",
    c.facts?.length ? `<ul>${c.facts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : "",
    c.intro ? `<p>${esc(c.intro)}</p>` : "",
    c.description ? `<p>${esc(c.description)}</p>` : "",
    ...(c.text ?? []).map((t) => `<section><h2>${esc(t.heading)}</h2>${t.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}</section>`),
    ...(c.sections ?? []).filter((s) => s.links.length).map((s) => `<section><h2>${esc(s.heading)}</h2>${list(s.links)}</section>`),
    `<nav aria-label="Shop">${list(navLinks())}</nav>`,
    `</div>`,
  ].join("");
}

/** Puts the server-rendered content inside the empty React root. */
export function injectBody(html: string, body: string): string {
  return html.replace(/<div id="root">\s*<\/div>/, () => `<div id="root">${body}</div>`);
}

export interface SeoOverride { title: string | null; meta_description: string | null; h1: string | null; image_alt: string | null }

/** Approved SEO wording replaces the generated title/description (facts stay in structured data). */
export function applyOverride(page: Page, o: SeoOverride | null | undefined): Page {
  if (!o) return page;
  return { ...page, title: o.title?.trim() || page.title, description: o.meta_description?.trim() || page.description };
}

export const productLink = (p: { id: number; name: string; price: string | number }): BodyLink => ({ href: `/product/${p.id}`, text: p.name, note: formatK(p.price) });

export function productBody(p: SeoProduct & { description: string | null }, related: { id: number; name: string; price: string | number }[], o?: SeoOverride | null): BodyContent {
  const category = p.categorySlug ? CATEGORIES[p.categorySlug] : undefined;
  return {
    h1: o?.h1?.trim() || p.name,
    breadcrumbs: [{ href: "/", text: "Home" }, ...(category ? [{ href: `/${p.categorySlug}`, text: category }] : [])],
    image: { src: p.image, alt: o?.image_alt?.trim() || p.name },
    facts: [`Price: ${formatK(p.price)}`, p.stock > 0 ? "In stock" : "Out of stock", `Sold by ${p.vendor}`, payText(), `Delivery in Zambia: ${formatK(SHIPPING_FEE_K)}`],
    description: p.description,
    sections: [{ heading: category ? `More ${category.toLowerCase()} in Zambia` : "More products", links: related.map(productLink) }],
  };
}

export function listingBody(path: string, products: { id: number; name: string; price: string | number }[]): BodyContent {
  if (path === "") return { h1: "Online shopping in Zambia", intro: `Shop phones, fashion, groceries and more from Zambian sellers. Prices in Kwacha. ${payText()}. Order online or on WhatsApp, no app needed.`, sections: [{ heading: "Products", links: products.map(productLink) }] };
  const name = CATEGORIES[path];
  return { h1: `${name} prices in Zambia`, breadcrumbs: [{ href: "/", text: "Home" }], intro: `Compare ${name.toLowerCase()} prices in Kwacha from local sellers. ${payText()}. Order online or on WhatsApp.`, sections: [{ heading: `${name} for sale`, links: products.map(productLink) }] };
}

export function simpleBody(page: Page, intro?: string): BodyContent {
  return { h1: page.title.replace(/ \| (Peza|PEZA Stories)$/, ""), intro: intro ?? page.description };
}

/** /llms.txt: a plain summary for AI assistants, from the same facts as the site. */
export function llmsTxt(categories: { slug: string; name: string }[]): string {
  return [
    "# Peza",
    "",
    `> Peza (shop.peza.africa) is an online marketplace in Zambia. Local sellers list products with prices in Zambian Kwacha (K). ${payText()}. Delivery within Zambia costs ${formatK(SHIPPING_FEE_K)}. Shoppers can order on the website or on WhatsApp, without an app.`,
    "",
    "## Shop",
    ...categories.map((c) => `- [${c.name}](${SITE}${CATEGORIES[c.slug] ? `/${c.slug}` : `/shop?cat=${c.slug}`})`),
    "",
    "## Information",
    `- [Delivery costs in Zambia](${SITE}/shipping)`,
    `- [Returns and refunds policy](${SITE}/returns)`,
    `- [Market prices in Zambia](${SITE}/market-prices)`,
    `- [PEZA Stories: business tips and buying guides](${SITE}/stories)`,
    `- [About Peza](${SITE}/about)`,
    "",
    "## Notes",
    "- Prices and stock change; the product page is the source of truth.",
    `- Sitemap: ${SITE}/sitemap.xml`,
    "",
  ].join("\n");
}

/** The full returns policy as text, so crawlers and AI search read the real terms. */
export function returnsBody(): BodyContent {
  return {
    h1: "Returns and refunds policy",
    intro: RETURN_POLICY_SUMMARY.join(" "),
    breadcrumbs: [{ href: "/", text: "Home" }],
    text: RETURN_POLICY.map((s) => ({ heading: s.heading, paragraphs: [...(s.paragraphs ?? []), ...(s.bullets ?? [])] })),
  };
}
