import { COD_EXPLAINER, COD_SHORT, MOBILE_MONEY_NOTE, SHIPPING_FEE_K } from "../../shared/payments.js";
import { normalizeZambianPhone } from "../lib/phone.js";

export type Cart = { productId: number; name: string; price: string; qty: number }[];
export interface Session {
  phone: string;
  state: "idle" | "menu" | "category" | "products" | "address" | "contact" | "confirm";
  context: { cart?: Cart; categories?: { slug: string; name: string }[]; listing?: number[]; address?: string; contactPhone?: string };
}
export interface ProductLite { id: number; name: string; price: string; stock: number }
export interface OrderLite { orderNumber: string; status: string; total: string; createdAt: Date }

/** Everything the bot needs from the outside world. Real impl: server/bot/store.ts. Tests use a fake. */
export interface BotStore {
  listCategories(): Promise<{ slug: string; name: string }[]>;
  listProducts(categorySlug: string): Promise<ProductLite[]>;
  searchProducts(term: string): Promise<ProductLite[]>;
  getProducts(ids: number[]): Promise<ProductLite[]>;
  recentOrders(phone: string): Promise<OrderLite[]>;
  placeOrder(args: { phone: string; cart: Cart; address: string; contactPhone: string }): Promise<{ orderNumber: string; total: string }>;
}

const k = (n: string | number) => `K${Number(n).toLocaleString("en-ZM", { maximumFractionDigits: 2 })}`;
const LINE = "─────────────";
const FOOTER = "\n\nReply *MENU* for the main menu.";
const MAX_LIST = 8;

export const MENU_TEXT = `*Peza* 🇿🇲 — shop on WhatsApp\n${LINE}\n1. 🛒 Shop\n2. 🧺 My cart\n3. 📦 Track my orders\n4. ❓ Help\n${LINE}\nReply with a number, or type what you want (e.g. *rice*).\n\n${COD_SHORT}: ${COD_EXPLAINER}\n${MOBILE_MONEY_NOTE}`;

export const STATUS_LABEL: Record<string, string> = {
  pending: "⏳ Waiting for confirmation", processing: "✅ Confirmed, being prepared", paid: "✅ Confirmed",
  shipped: "🚚 On the way", delivered: "📦 Delivered", cancelled: "❌ Cancelled",
};

const GREETINGS = new Set(["hi", "hello", "hey", "start", "menu", "home", "mwabonwa", "bwanji", "hie"]);

export function emptySession(phone: string): Session {
  return { phone, state: "idle", context: {} };
}

function cartTotal(cart: Cart): number { return cart.reduce((s, i) => s + Number(i.price) * i.qty, 0); }

function renderCart(cart: Cart): string {
  if (!cart.length) return `Your cart is empty 🧺\n\nReply *1* to start shopping.${FOOTER}`;
  const lines = cart.map((i) => `• ${i.name} ×${i.qty} = ${k(Number(i.price) * i.qty)}`).join("\n");
  const sub = cartTotal(cart);
  return `🧺 *Your cart*\n${LINE}\n${lines}\n${LINE}\nItems: ${k(sub)}\nDelivery: ${k(SHIPPING_FEE_K)}\n*Total: ${k(sub + SHIPPING_FEE_K)}*\n\nReply *CHECKOUT* to order, *CLEAR* to empty, or keep shopping.`;
}

function renderListing(title: string, products: ProductLite[]): string {
  const lines = products.map((p, i) => `${i + 1}. *${p.name}* — ${k(p.price)}${p.stock <= 0 ? " (sold out)" : ""}`).join("\n");
  return `${title}\n${LINE}\n${lines}\n${LINE}\nReply with a number to add it to your cart.\nReply *CART* to review or *CHECKOUT* to order.${FOOTER}`;
}

async function showCategories(s: Session, store: BotStore): Promise<string> {
  const cats = await store.listCategories();
  if (!cats.length) return `The shop is being stocked. Please check back soon.${FOOTER}`;
  s.state = "category";
  s.context.categories = cats.slice(0, MAX_LIST * 2);
  const lines = s.context.categories.map((c, i) => `${i + 1}. ${c.name}`).join("\n");
  return `🛒 *Shop by category*\n${LINE}\n${lines}\n${LINE}\nReply with a number, or type what you are looking for (e.g. *rice*).${FOOTER}`;
}

async function showSearch(s: Session, store: BotStore, term: string): Promise<string> {
  const found = (await store.searchProducts(term)).filter((p) => p.stock > 0).slice(0, MAX_LIST);
  if (!found.length) return `I could not find "${term}" 😔\n\nTry another word, or reply *1* to browse categories.${FOOTER}`;
  s.state = "products";
  s.context.listing = found.map((p) => p.id);
  return renderListing(`🔎 *Results for "${term}"*`, found);
}

async function showTrack(s: Session, store: BotStore): Promise<string> {
  const orders = await store.recentOrders(s.phone);
  if (!orders.length) return `You have no orders yet 📦\n\nReply *1* to start shopping.${FOOTER}`;
  const lines = orders.slice(0, 3).map((o) => `#${o.orderNumber}\n   ${STATUS_LABEL[o.status] ?? o.status} — ${k(o.total)}`).join("\n\n");
  return `📦 *Your recent orders*\n${LINE}\n${lines}${FOOTER}`;
}

async function addToCart(s: Session, store: BotStore, index: number): Promise<string> {
  const id = s.context.listing?.[index];
  if (!id) return `Please reply with a number from the list.${FOOTER}`;
  const [product] = await store.getProducts([id]);
  if (!product || product.stock <= 0) return `Sorry, that item is sold out. Pick another number.${FOOTER}`;
  const cart = s.context.cart ?? [];
  const existing = cart.find((c) => c.productId === id);
  if (existing) {
    if (existing.qty + 1 > product.stock) return `Only ${product.stock} of *${product.name}* left. Pick another item or reply *CART*.${FOOTER}`;
    existing.qty += 1;
  } else {
    cart.push({ productId: id, name: product.name, price: product.price, qty: 1 });
  }
  s.context.cart = cart;
  const sub = cartTotal(cart);
  return `✅ *${product.name}* added.\n\nCart: ${cart.reduce((n, i) => n + i.qty, 0)} item(s), ${k(sub)} before delivery.\n\nPick another number to add more, or reply *CHECKOUT* to order, *CART* to review.`;
}

/** Refresh prices from the database so the summary matches what the server will charge. */
async function repriced(cart: Cart, store: BotStore): Promise<{ cart: Cart; problem?: string }> {
  const fresh = await store.getProducts(cart.map((c) => c.productId));
  const byId = new Map(fresh.map((p) => [p.id, p]));
  const out: Cart = [];
  for (const item of cart) {
    const p = byId.get(item.productId);
    if (!p || p.stock <= 0) return { cart, problem: `*${item.name}* is no longer available. Reply *CART* to review your cart.` };
    if (item.qty > p.stock) return { cart, problem: `Only ${p.stock} of *${p.name}* left. Reply *CART* to review your cart.` };
    out.push({ ...item, name: p.name, price: p.price });
  }
  return { cart: out };
}

/**
 * One inbound text -> one reply. Mutates the session in place; the caller persists it.
 * No AI, no free-form payment promises: every payment sentence comes from shared/payments.
 */
export async function handleMessage(s: Session, rawText: string, store: BotStore): Promise<string> {
  const input = rawText.trim();
  const msg = input.toLowerCase();
  s.context ||= {};

  if (!input) return `I can read text messages. Reply *MENU* to see what I can do.`;

  // ── global commands (work in every state) ──
  if (GREETINGS.has(msg) || msg === "0" || msg === "back") { s.state = "menu"; return MENU_TEXT; }
  if (msg === "cart" || msg === "2" && s.state === "menu") { return renderCart(s.context.cart ?? []); }
  if (msg === "clear") { s.context.cart = []; return `🗑 Cart cleared.\n\nReply *1* to shop.${FOOTER}`; }
  if (msg === "track" || msg === "orders" || (msg === "3" && s.state === "menu")) return showTrack(s, store);
  if (msg === "help" || (msg === "4" && s.state === "menu")) {
    return `*Peza help* 🆘\n${LINE}\n• *MENU* — main menu\n• *CART* — your cart\n• *CHECKOUT* — place an order\n• *TRACK* — your orders\n${LINE}\n${COD_SHORT}: ${COD_EXPLAINER}\n${MOBILE_MONEY_NOTE}\n\nWeb shop: shop.peza.africa`;
  }
  if (msg === "checkout") {
    if (!s.context.cart?.length) return `Your cart is empty 🧺\n\nReply *1* to start shopping.${FOOTER}`;
    const check = await repriced(s.context.cart, store);
    if (check.problem) return check.problem;
    s.context.cart = check.cart;
    s.state = "address";
    return `🏠 *Delivery address*\n\nWhere should we deliver?\nExample: *Plot 45, Kabulonga, near Shoprite*\n\nType your address 👇\n(Reply *0* to cancel)`;
  }

  // ── state handlers ──
  switch (s.state) {
    case "address": {
      if (input.length < 5 || /^\d+$/.test(input)) return `⚠️ Please type a full delivery address (area, street or landmark).\n\nExample: *Plot 45, Kabulonga, near Shoprite*`;
      s.context.address = input.slice(0, 300);
      s.state = "contact";
      const sender = normalizeZambianPhone(s.phone);
      return `📞 *Contact number*\n\nWhich number should the rider call?\nReply *YES* to use ${sender ?? s.phone}, or type another number.`;
    }
    case "contact": {
      const chosen = msg === "yes" || msg === "y" ? normalizeZambianPhone(s.phone) : normalizeZambianPhone(input);
      if (!chosen) return `⚠️ That number does not look right.\n\nExample: *0977 123 456*\nOr reply *YES* to use your WhatsApp number.`;
      s.context.contactPhone = chosen;
      const check = await repriced(s.context.cart ?? [], store);
      if (check.problem) { s.state = "menu"; return check.problem; }
      s.context.cart = check.cart;
      s.state = "confirm";
      const sub = cartTotal(check.cart);
      const lines = check.cart.map((i) => `• ${i.name} ×${i.qty} = ${k(Number(i.price) * i.qty)}`).join("\n");
      return `📋 *Order summary*\n${LINE}\n${lines}\n${LINE}\nItems: ${k(sub)}\nDelivery: ${k(SHIPPING_FEE_K)}\n*Total: ${k(sub + SHIPPING_FEE_K)}*\n\n📍 ${s.context.address}\n📞 ${chosen}\n\n💵 ${COD_SHORT}. ${COD_EXPLAINER}\n${MOBILE_MONEY_NOTE}\n\nReply *CONFIRM* to place your order, or *0* to cancel.`;
    }
    case "confirm": {
      if (msg !== "confirm" && msg !== "yes") return `Reply *CONFIRM* to place your order, or *0* to cancel.`;
      const { cart, address, contactPhone } = s.context;
      if (!cart?.length || !address || !contactPhone) { s.state = "menu"; return `Something went missing. Let's start again.\n\n${MENU_TEXT}`; }
      try {
        const placed = await store.placeOrder({ phone: s.phone, cart, address, contactPhone });
        s.context = {};
        s.state = "menu";
        return `🎉 *Order placed!*\n${LINE}\nOrder: *#${placed.orderNumber}*\nTotal: *${k(placed.total)}*\n${LINE}\n💵 ${COD_SHORT}. ${COD_EXPLAINER}\nThe seller has been notified and will contact you.\n\nReply *TRACK* to follow your order, or *MENU*.`;
      } catch (e) {
        s.state = "confirm";
        const detail = e instanceof Error ? e.message : "";
        return `Sorry, we could not place that order. ${detail ? detail + "\n\n" : ""}Reply *CONFIRM* to try again, or *CART* to change your items.`;
      }
    }
    case "category": {
      const n = Number(msg);
      if (Number.isInteger(n) && n >= 1 && s.context.categories?.[n - 1]) {
        const cat = s.context.categories[n - 1];
        const items = (await store.listProducts(cat.slug)).filter((p) => p.stock > 0).slice(0, MAX_LIST);
        if (!items.length) return `No items in *${cat.name}* yet 😔\n\nPick another category.${FOOTER}`;
        s.state = "products";
        s.context.listing = items.map((p) => p.id);
        return renderListing(`*${cat.name}*`, items);
      }
      if (Number.isInteger(n)) return `Please reply with a number from the list.${FOOTER}`;
      return showSearch(s, store, input);
    }
    case "products": {
      const n = Number(msg);
      if (Number.isInteger(n) && n >= 1) return addToCart(s, store, n - 1);
      return showSearch(s, store, input);
    }
    default: {
      if (msg === "1") return showCategories(s, store);
      if (/^\d+$/.test(msg)) { s.state = "menu"; return `Please reply with a number from the menu.\n\n${MENU_TEXT}`; }
      return showSearch(s, store, input);
    }
  }
}
