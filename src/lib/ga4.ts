// Google Analytics 4, only when VITE_GA4_MEASUREMENT_ID is set at build time.
// The measurement ID is public by design; no secrets live here.
// Purchases are sent once per order (transaction_id) so they are never double-counted.

declare global {
  interface Window { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void }
}

const ID = (import.meta.env.VITE_GA4_MEASUREMENT_ID as string | undefined)?.trim();
const SENT_KEY = "pz_ga4_purchases";
let started = false;

export const ga4Enabled = () => !!ID && /^G-[A-Z0-9]+$/.test(ID);

export function initGa4() {
  if (started || !ga4Enabled() || typeof window === "undefined") return;
  started = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer!.push(arguments); }; // eslint-disable-line prefer-rest-params
  window.gtag("js", new Date());
  window.gtag("config", ID, { send_page_view: false });
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${ID}`;
  document.head.appendChild(s);
}

export function ga4Event(name: string, params: Record<string, unknown> = {}) {
  if (!ga4Enabled() || typeof window === "undefined" || !window.gtag) return;
  window.gtag("event", name, params);
}

export function ga4PageView(path: string) {
  ga4Event("page_view", { page_path: path, page_location: window.location.href, page_title: document.title });
}

/** Returns false if this order was already reported from this browser. */
export function ga4Purchase(order: { id: number; orderNumber?: string; total: number | string; items?: { id: number; name: string; price: number | string; quantity: number }[] }): boolean {
  if (!ga4Enabled()) return false;
  const txn = order.orderNumber || String(order.id);
  let sent: string[] = [];
  try { sent = JSON.parse(localStorage.getItem(SENT_KEY) ?? "[]"); } catch { /* ignore */ }
  if (sent.includes(txn)) return false;
  ga4Event("purchase", {
    transaction_id: txn, currency: "ZMW", value: Number(order.total),
    items: (order.items ?? []).map((i) => ({ item_id: String(i.id), item_name: i.name, price: Number(i.price), quantity: i.quantity })),
  });
  try { localStorage.setItem(SENT_KEY, JSON.stringify([...sent, txn].slice(-50))); } catch { /* ignore */ }
  return true;
}
