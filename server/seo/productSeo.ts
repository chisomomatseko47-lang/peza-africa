// Product SEO automation: proposes titles, descriptions, H1, alt text,
// structured data and internal links. Never invents facts; every proposal
// waits for approval before it touches a live page.

import { formatK } from "../../src/lib/money.js";
import { payText, productPage, SITE } from "../lib/seo.js";
import { RESEARCH_RULES, geminiJson, geminiModel } from "./gemini.js";

export interface ProductFacts { id: number; name: string; description: string | null; price: string | number; comparePrice: string | number | null; image: string; stock: number; categorySlug: string | null; categoryName: string | null; vendor: string; slug: string | null }
export interface ProductProposal {
  seoTitle: string; metaDescription: string; h1: string; imageAlt: string;
  description: string | null; descriptionNote: string;
  structuredData: object[]; internalLinks: { href: string; anchor: string }[]; keywordClusters: string[];
}

// Claims that need proof. A draft may only use them if the product facts already do.
const RISKY = /\b(warranty|guarantee[d]?|genuine|original|authentic|certified|official|brand[- ]new|best|cheapest|#1|number one|leading|top[- ]rated|free delivery|free shipping|same[- ]day|next[- ]day|award|organic|waterproof|imported|5g|4g)\b/gi;

/**
 * True when the draft adds a number or a claim the source facts don't contain.
 * Deliberately strict: a rejected draft just means the template text is used.
 */
export function introducesNewFacts(sourceText: string, draft: string): string[] {
  const src = sourceText.toLowerCase();
  const srcNums = new Set((src.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(/,/g, "")));
  const problems: string[] = [];
  for (const n of draft.match(/\d+(?:[.,]\d+)?/g) ?? []) if (!srcNums.has(n.replace(/,/g, ""))) problems.push(`number "${n}"`);
  for (const m of draft.match(RISKY) ?? []) if (!src.includes(m.toLowerCase())) problems.push(`claim "${m}"`);
  return [...new Set(problems)];
}

const fit = (max: number, ...o: string[]) => o.find((s) => s.length <= max) ?? `${o[o.length - 1].slice(0, max - 1).trimEnd()}…`;

export function templateProposal(p: ProductFacts, related: { id: number; name: string }[], clusters: string[]): ProductProposal {
  const page = productPage({ id: p.id, name: p.name, slug: p.slug, price: p.price, image: p.image, stock: p.stock, categorySlug: p.categorySlug, vendor: p.vendor });
  return {
    seoTitle: page.title,
    metaDescription: page.description,
    h1: p.name,
    imageAlt: fit(120, `${p.name}${p.categoryName ? ` – ${p.categoryName}` : ""}`, p.name),
    description: null,
    descriptionNote: "Kept as is. Add a description only from facts the seller confirms (size, model, materials).",
    structuredData: page.jsonLd ?? [],
    internalLinks: [
      ...(p.categorySlug && p.categoryName ? [{ href: `/${p.categorySlug}`, anchor: `${p.categoryName} prices in Zambia` }] : []),
      ...related.slice(0, 4).map((r) => ({ href: `/product/${r.id}`, anchor: r.name })),
    ],
    keywordClusters: clusters,
  };
}

/** Optional Gemini rewrite of a thin description, kept only if it passes the fact check. */
export async function aiDescription(p: ProductFacts, env: NodeJS.ProcessEnv = process.env, fetchImpl?: typeof fetch): Promise<{ text: string; model: string } | { rejected: string[] } | null> {
  const facts = [`Name: ${p.name}`, `Price: ${formatK(p.price)}`, p.categoryName && `Category: ${p.categoryName}`, `Seller: ${p.vendor}`, p.description && `Seller's description: ${p.description}`, `Payment: ${payText()}`, "Ordering: online at shop.peza.africa or on WhatsApp"].filter(Boolean).join("\n");
  const out = await geminiJson<{ description?: string }>(RESEARCH_RULES,
    `Write a product description of 40-90 words for this product page, using ONLY these facts. Do not add specifications, materials, sizes, warranties or claims that are not listed. Return {"description": "..."}.\n\n${facts}`,
    { env, fetchImpl, maxTokens: 400 });
  if (!out?.description) return null;
  const text = out.description.replace(/\s+/g, " ").trim();
  const problems = introducesNewFacts(`${facts} ${p.name} ${formatK(p.price)} ${p.price}`, text);
  return problems.length ? { rejected: problems } : { text, model: geminiModel(env) };
}

export const productUrl = (id: number) => `${SITE}/product/${id}`;
