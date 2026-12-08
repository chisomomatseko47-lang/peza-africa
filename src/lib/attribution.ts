// First-party visit tracking: where a shopper came from, what they looked at,
// and which order it led to. No third-party scripts; data goes to /api/t.
// GA4 (optional) gets the same events through ./ga4.

import { EVENT_TYPES, newRefCode, parseTouch, startsNewSession, whatsappText, type EventType, type Touch } from "../../shared/attribution";
import { ga4Event } from "./ga4";

const VISITOR_KEY = "pz_vid";
const SESSION_KEY = "pz_session";

interface StoredSession { id: string; refCode: string; lastSeen: number; touch: Touch; sent: boolean }

const storage = (): Storage | null => { try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; } };
const uuid = () => (crypto?.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16)));

function visitorId(): string {
  const s = storage();
  let id = s?.getItem(VISITOR_KEY);
  if (!id) { id = uuid(); s?.setItem(VISITOR_KEY, id); }
  return id;
}

function readSession(): StoredSession | null {
  try { return JSON.parse(storage()?.getItem(SESSION_KEY) ?? "null"); } catch { return null; }
}
function writeSession(s: StoredSession) { storage()?.setItem(SESSION_KEY, JSON.stringify(s)); }

function send(body: object) {
  const payload = JSON.stringify(body);
  try {
    if (navigator.sendBeacon?.("/api/t", new Blob([payload], { type: "application/json" }))) return;
  } catch { /* fall through */ }
  fetch("/api/t", { method: "POST", body: payload, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
}

const device = () => (/Mobi|Android|iPhone/i.test(navigator.userAgent) ? "mobile" : /iPad|Tablet/i.test(navigator.userAgent) ? "tablet" : "desktop");

/** The current visit, started from this page's URL and referrer if needed. */
export function currentSession(): StoredSession {
  const now = Date.now();
  const prev = readSession();
  // Only the first page of a visit carries the real referrer; in-app navigation keeps the visit.
  const touch = parseTouch(window.location.href, prev ? null : document.referrer);
  if (startsNewSession(touch, prev, now)) {
    const s: StoredSession = { id: uuid(), refCode: newRefCode(), lastSeen: now, touch, sent: false };
    writeSession(s);
    return s;
  }
  const s = { ...prev!, lastSeen: now };
  writeSession(s);
  return s;
}

export function track(type: EventType, data: { path?: string; productId?: number; categorySlug?: string; value?: number; orderId?: number } = {}) {
  if (typeof window === "undefined" || !EVENT_TYPES.includes(type)) return;
  try {
    const s = currentSession();
    send({
      v: 1, visitorId: visitorId(), sessionId: s.id, refCode: s.refCode,
      ...(s.sent ? {} : { touch: s.touch, device: device() }),
      event: { type, path: data.path ?? window.location.pathname, productId: data.productId, categorySlug: data.categorySlug, value: data.value, orderId: data.orderId },
    });
    if (!s.sent) writeSession({ ...s, sent: true });
  } catch { /* tracking must never break the shop */ }
}

/** Call on every route change. */
export function trackPageView(pathname: string) {
  const product = /^\/product\/(\d+)/.exec(pathname)?.[1];
  if (product) return track("product_view", { path: pathname, productId: Number(product) });
  const cat = new URLSearchParams(window.location.search).get("cat") || /^\/(electronics|home|fashion|groceries|auto|beauty|baby-kids|agro)$/.exec(pathname)?.[1];
  if (cat) return track("category_view", { path: pathname, categorySlug: cat });
  track("page_view", { path: pathname });
}

/** wa.me link whose message carries this visit's ref code. */
export function whatsappHref(phone: string, base: string, productId?: number): string {
  let ref: string | null = null;
  try { ref = currentSession().refCode; } catch { /* no storage */ }
  return `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(whatsappText(base, ref, productId))}`;
}

export function trackWhatsAppClick(productId?: number) {
  track("wa_click", { productId });
  ga4Event("generate_lead", { method: "whatsapp", ...(productId ? { items: [{ item_id: String(productId) }] } : {}) });
}

export function sessionIdForOrder(): string | null {
  return readSession()?.id ?? null;
}
