// Social SEO drafts for Facebook, Instagram, WhatsApp Business and TikTok.
// Drafts only: no platform API publishes or edits anything. A person copies
// an approved draft into the platform, then marks it posted.

import { formatK } from "../../src/lib/money.js";
import { withUtm, whatsappText } from "../../shared/attribution.js";
import { payText, SITE } from "../lib/seo.js";

export type Platform = "facebook" | "instagram" | "whatsapp" | "tiktok";
export interface SocialProduct { id: number; name: string; price: string | number; categoryName: string | null; categorySlug: string | null; vendor: string; stock: number }
export interface SocialDraft { platform: Platform; kind: "post" | "reel" | "catalog_item" | "video" | "profile"; title: string; body: Record<string, unknown>; rationale: string }

/** Platform facts the system relies on. Checked against each platform's docs; publishing APIs are NOT connected. */
export const PLATFORM_CAPABILITIES: Record<Platform, { publishing: string; editing: string; discovery: string }> = {
  facebook: { publishing: "Possible via Graph API with a Page token and pages_manage_posts approval. Not connected.", editing: "Page details need a Page token. Not connected.", discovery: "Facebook search, Marketplace, shared links (Open Graph tags)." },
  instagram: { publishing: "Possible via Instagram Graph API for Business accounts after Meta app review. Not connected.", editing: "Profile fields can't be edited by API.", discovery: "Instagram keyword search uses name, username, bio, captions and alt text." },
  whatsapp: { publishing: "Catalogue items can be managed through Meta Commerce Manager. Not connected. The Infobip/Meta messaging number is not touched.", editing: "Business profile can be updated through the Cloud API; left alone on purpose.", discovery: "Click-to-chat links, catalogue, WhatsApp Business directory where available." },
  tiktok: { publishing: "Content Posting API needs an approved developer app. Not connected.", editing: "Profile can't be edited by API.", discovery: "TikTok search reads captions, on-screen text, spoken words (auto-captions) and hashtags." },
};

const hashtag = (s: string) => `#${s.replace(/&/g, "and").replace(/[^a-z0-9]/gi, "")}`;
const link = (id: number, platform: Platform, campaign: string) => withUtm(`${SITE}/product/${id}`, { source: platform, medium: "social", campaign, content: `product_${id}` });

/** Hashtag ideas to check in each app's own search before use. Not research results. */
export function hashtagCandidates(p: SocialProduct): string[] {
  return [...new Set(["#Zambia", "#Lusaka", "#ZambianBusiness", "#ShopLocal", "#ShopZambia", p.categoryName ? hashtag(`${p.categoryName}Zambia`) : null, hashtag(p.name.split(/\s+/).slice(0, 2).join(""))].filter(Boolean) as string[])];
}

export function productDrafts(p: SocialProduct, campaign: string, whatsappNumber = "260570230160"): SocialDraft[] {
  const price = formatK(p.price);
  const stock = p.stock > 0 ? "In stock now." : "Ask us when it's back.";
  const tags = hashtagCandidates(p);
  const note = "Hashtags are candidates: check them in the app's search before posting. Link carries UTM tags so sales are attributed.";
  const waText = whatsappText(`Hi! I'm interested in "${p.name}" (${price}) on PEZA.`, null);
  return [
    { platform: "facebook", kind: "post", title: `Facebook post: ${p.name}`, rationale: "Product post with keywords people search on Facebook (product name, price, Zambia).",
      body: { text: `${p.name} – ${price} in Zambia.\n${stock} ${payText()}. Order online or on WhatsApp, no app needed.\n\n👉 ${link(p.id, "facebook", campaign)}`, link: link(p.id, "facebook", campaign), keywords: [p.name, `${p.categoryName ?? "products"} in Zambia`, "cash on delivery"], note } },
    { platform: "instagram", kind: "post", title: `Instagram caption: ${p.name}`, rationale: "Instagram search reads captions and alt text; first line carries the keywords.",
      body: { caption: `${p.name} for ${price} 🇿🇲\n${stock} ${payText()}.\nShop: link in bio or DM us.\n\n${tags.join(" ")}`, altText: `${p.name}${p.categoryName ? `, ${p.categoryName.toLowerCase()}` : ""}, sold on Peza Zambia`, linkInBio: link(p.id, "instagram", campaign), hashtagCandidates: tags, note } },
    { platform: "tiktok", kind: "video", title: `TikTok video idea: ${p.name}`, rationale: "TikTok search matches spoken words, on-screen text and captions.",
      body: {
        hook: `Looking for ${p.name} in Zambia? Here's the price.`,
        spokenKeywords: [p.name, `${p.categoryName ?? "products"} in Zambia`, "price in Kwacha", "cash on delivery"],
        onScreenText: [`${p.name}`, `${price}`, payText()],
        caption: `${p.name} – ${price} in Zambia. ${payText()}. ${tags.slice(0, 4).join(" ")}`,
        link: link(p.id, "tiktok", campaign), hashtagCandidates: tags,
        note: "Film the real product (no stock photos). Say the product name and price out loud in the first 3 seconds.",
      } },
    { platform: "whatsapp", kind: "catalog_item", title: `WhatsApp catalogue item: ${p.name}`, rationale: "Clear catalogue titles and a click-to-chat link with a prefilled message.",
      body: {
        itemName: p.name.slice(0, 65), price, description: `${p.name}. ${p.categoryName ? `${p.categoryName}. ` : ""}${stock} ${payText()}. Sold by ${p.vendor}.`.slice(0, 300),
        websiteLink: withUtm(`${SITE}/product/${p.id}`, { source: "whatsapp", medium: "catalog", campaign, content: `product_${p.id}` }),
        clickToChat: `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(waText)}`,
        note: "Add by hand in WhatsApp Business / Commerce Manager. The Infobip messaging setup is not changed.",
      } },
  ];
}

/** Profile wording built from verified facts only. */
export function profileDrafts(facts: { categories: string[] }): SocialDraft[] {
  const cats = facts.categories.slice(0, 5).join(", ").toLowerCase();
  const base = `Online shopping in Zambia: ${cats} and more from local sellers. Prices in Kwacha. ${payText()}. Order at shop.peza.africa or on WhatsApp.`;
  return [
    { platform: "facebook", kind: "profile", title: "Facebook Page description", rationale: "Page About text is indexed by Facebook and Google.", body: { about: base.slice(0, 255), website: withUtm(SITE, { source: "facebook", medium: "profile", campaign: "page_about" }) } },
    { platform: "instagram", kind: "profile", title: "Instagram bio", rationale: "Name field and bio are what Instagram search matches.", body: { nameField: "Peza | Online Shopping Zambia", bio: `🇿🇲 Shop ${cats}\n💵 ${payText()}\n💬 Order on WhatsApp`.slice(0, 150), link: withUtm(SITE, { source: "instagram", medium: "profile", campaign: "bio" }) } },
    { platform: "tiktok", kind: "profile", title: "TikTok bio", rationale: "Short, keyword-led bio; TikTok search matches the name and bio.", body: { nameField: "Peza Zambia Shopping", bio: `Shop ${cats} in Zambia. ${payText()}.`.slice(0, 80), link: withUtm(SITE, { source: "tiktok", medium: "profile", campaign: "bio" }) } },
    { platform: "whatsapp", kind: "profile", title: "WhatsApp Business profile description", rationale: "Shown on the business profile; keep it factual.", body: { description: base.slice(0, 512), website: withUtm(SITE, { source: "whatsapp", medium: "profile", campaign: "business_profile" }), note: "Edit by hand in WhatsApp Business. Not changed through the API, so the Infobip/Meta setup stays as is." } },
  ];
}
