// Where a visit came from. Pure functions shared by the browser (capture),
// the server (validation, WhatsApp ref parsing) and tests.

export type ChannelGroup = "organic_search" | "paid_search" | "paid_social" | "social" | "whatsapp" | "ai_search" | "email" | "referral" | "direct";

export interface Touch {
  channelGroup: ChannelGroup;
  source: string | null;
  medium: string | null;
  campaign: string | null;
  term: string | null;
  content: string | null;
  clickIdType: string | null;
  clickId: string | null;
  referrerHost: string | null;
  landingPath: string;
}

export const SESSION_TIMEOUT_MS = 30 * 60 * 1000;
const CLICK_IDS = ["gclid", "gbraid", "wbraid", "fbclid", "ttclid", "msclkid"] as const;
const OWN_HOSTS = /(^|\.)peza\.africa$/;

const SEARCH: [RegExp, string][] = [
  [/(^|\.)google\.[a-z.]+$/, "google"], [/(^|\.)bing\.com$/, "bing"], [/(^|\.)yahoo\.[a-z.]+$/, "yahoo"],
  [/(^|\.)duckduckgo\.com$/, "duckduckgo"], [/(^|\.)yandex\.[a-z.]+$/, "yandex"], [/(^|\.)ecosia\.org$/, "ecosia"],
];
const AI: [RegExp, string][] = [
  [/(^|\.)chatgpt\.com$|(^|\.)openai\.com$/, "chatgpt"], [/(^|\.)perplexity\.ai$/, "perplexity"],
  [/^gemini\.google\.com$|^bard\.google\.com$/, "gemini"], [/(^|\.)copilot\.microsoft\.com$/, "copilot"],
  [/(^|\.)claude\.ai$/, "claude"], [/(^|\.)you\.com$/, "you"], [/(^|\.)meta\.ai$/, "meta_ai"],
];
const SOCIAL: [RegExp, string][] = [
  [/(^|\.)facebook\.com$|^fb\.me$|(^|\.)fb\.com$/, "facebook"], [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)tiktok\.com$/, "tiktok"], [/^t\.co$|(^|\.)twitter\.com$|(^|\.)x\.com$/, "x"],
  [/(^|\.)linkedin\.com$|^lnkd\.in$/, "linkedin"], [/(^|\.)youtube\.com$|^youtu\.be$/, "youtube"],
  [/(^|\.)pinterest\.[a-z.]+$/, "pinterest"], [/(^|\.)snapchat\.com$/, "snapchat"],
];
const WHATSAPP = /(^|\.)whatsapp\.com$|^wa\.me$/;

const SOURCE_ALIASES: Record<string, string> = { fb: "facebook", ig: "instagram", wa: "whatsapp", tt: "tiktok", "l.facebook.com": "facebook", "m.facebook.com": "facebook" };
const SOCIAL_SOURCES = new Set(["facebook", "instagram", "tiktok", "x", "linkedin", "youtube", "pinterest", "snapchat"]);
const SEARCH_SOURCES = new Set(["google", "bing", "yahoo", "duckduckgo", "yandex", "ecosia"]);
const AI_SOURCES = new Set(["chatgpt", "perplexity", "gemini", "copilot", "claude", "you", "meta_ai"]);

const clean = (v: string | null | undefined, max = 200): string | null => {
  const s = (v ?? "").trim().toLowerCase().slice(0, max);
  return s || null;
};

function hostOf(referrer: string | null | undefined): string | null {
  if (!referrer) return null;
  try { return new URL(referrer).hostname.toLowerCase().replace(/^www\./, ""); } catch { return null; }
}

function match(host: string, list: [RegExp, string][]): string | null {
  for (const [re, name] of list) if (re.test(host)) return name;
  return null;
}

/** Classify a landing URL + document.referrer into one touch. */
export function parseTouch(href: string, referrer?: string | null): Touch {
  const url = new URL(href, "https://shop.peza.africa");
  const q = url.searchParams;
  const referrerHost = hostOf(referrer);
  const external = referrerHost && !OWN_HOSTS.test(referrerHost) ? referrerHost : null;
  let source = clean(q.get("utm_source"));
  if (source && SOURCE_ALIASES[source]) source = SOURCE_ALIASES[source];
  const medium = clean(q.get("utm_medium"));
  const touch: Touch = {
    channelGroup: "direct", source, medium, campaign: clean(q.get("utm_campaign")), term: clean(q.get("utm_term")), content: clean(q.get("utm_content")),
    clickIdType: null, clickId: null, referrerHost: external, landingPath: (url.pathname + (q.get("cat") ? `?cat=${q.get("cat")}` : "")).slice(0, 300),
  };
  for (const id of CLICK_IDS) {
    const v = q.get(id);
    if (v) { touch.clickIdType = id; touch.clickId = v.slice(0, 300); break; }
  }

  const paidMedium = !!medium && /^(cpc|ppc|paid|paidsearch|paid_search|cpm|paid_social|paidsocial|ads?)$/.test(medium);
  if (source || medium) {
    const s = source ?? "";
    if (medium === "email" || s === "email" || s === "newsletter") touch.channelGroup = "email";
    else if (s === "whatsapp" || medium === "whatsapp") touch.channelGroup = "whatsapp";
    else if (AI_SOURCES.has(s)) touch.channelGroup = "ai_search";
    else if (SEARCH_SOURCES.has(s)) touch.channelGroup = paidMedium ? "paid_search" : "organic_search";
    else if (SOCIAL_SOURCES.has(s)) touch.channelGroup = paidMedium ? "paid_social" : "social";
    else touch.channelGroup = paidMedium ? "paid_search" : "referral";
    return touch;
  }
  // No UTM tags: click IDs mean ads, then fall back to the referrer.
  if (touch.clickIdType === "gclid" || touch.clickIdType === "gbraid" || touch.clickIdType === "wbraid") return { ...touch, channelGroup: "paid_search", source: "google", medium: "cpc" };
  if (touch.clickIdType === "msclkid") return { ...touch, channelGroup: "paid_search", source: "bing", medium: "cpc" };
  // fbclid and ttclid are added to organic shares too, so they only name the platform.
  if (touch.clickIdType === "fbclid") return { ...touch, channelGroup: "social", source: external && /instagram/.test(external) ? "instagram" : "facebook" };
  if (touch.clickIdType === "ttclid") return { ...touch, channelGroup: "social", source: "tiktok" };
  if (!external) return touch;
  const ai = match(external, AI);
  if (ai) return { ...touch, channelGroup: "ai_search", source: ai, medium: "referral" };
  const search = match(external, SEARCH);
  if (search) return { ...touch, channelGroup: "organic_search", source: search, medium: "organic" };
  const social = match(external, SOCIAL);
  if (social) return { ...touch, channelGroup: "social", source: social, medium: "referral" };
  if (WHATSAPP.test(external)) return { ...touch, channelGroup: "whatsapp", source: "whatsapp", medium: "referral" };
  return { ...touch, channelGroup: "referral", source: external, medium: "referral" };
}

/** A touch that names a campaign or a new external source starts a new visit. */
export function startsNewSession(touch: Touch, previous: { lastSeen: number; touch: Pick<Touch, "source" | "campaign" | "channelGroup"> } | null, now: number): boolean {
  if (!previous || now - previous.lastSeen > SESSION_TIMEOUT_MS) return true;
  if (touch.channelGroup === "direct") return false;
  return touch.source !== previous.touch.source || touch.campaign !== previous.touch.campaign;
}

// ------------------------------------------------------------ WhatsApp ref codes
// Put in the pre-filled WhatsApp text so a chat can be tied back to the visit
// that started it. Example: "Ref: PZ-36-K7Q2MX" (product 36) or "Ref: PZ-K7Q2MX".

const REF_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L
export function newRefCode(random: () => number = Math.random): string {
  let s = "";
  for (let i = 0; i < 6; i++) s += REF_ALPHABET[Math.floor(random() * REF_ALPHABET.length)];
  return s;
}

export function refLabel(refCode: string, productId?: number | null): string {
  return productId ? `PZ-${productId}-${refCode}` : `PZ-${refCode}`;
}

/** Finds a ref in a WhatsApp message body. */
export function parseRefLabel(text: string | null | undefined): { refCode: string; productId: number | null } | null {
  const m = /\bPZ-(?:(\d{1,9})-)?([A-HJKMNP-Z2-9]{6})\b/.exec(text ?? "");
  return m ? { refCode: m[2], productId: m[1] ? Number(m[1]) : null } : null;
}

/** The pre-filled message for a "chat on WhatsApp" link. */
export function whatsappText(base: string, refCode: string | null, productId?: number | null): string {
  return refCode ? `${base}\n\nRef: ${refLabel(refCode, productId)}` : base;
}

/** Adds consistent UTM tags to a link PEZA shares on another platform. */
export function withUtm(url: string, utm: { source: string; medium: string; campaign: string; content?: string; term?: string }): string {
  const u = new URL(url, "https://shop.peza.africa");
  const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  u.searchParams.set("utm_source", slug(utm.source));
  u.searchParams.set("utm_medium", slug(utm.medium));
  u.searchParams.set("utm_campaign", slug(utm.campaign));
  if (utm.content) u.searchParams.set("utm_content", slug(utm.content));
  if (utm.term) u.searchParams.set("utm_term", utm.term.trim().toLowerCase());
  return u.toString();
}

export const EVENT_TYPES = ["page_view", "product_view", "category_view", "add_to_cart", "wa_click", "checkout_start", "purchase"] as const;
export type EventType = (typeof EVENT_TYPES)[number];
