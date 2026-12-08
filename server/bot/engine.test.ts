import { describe, it, expect } from "vitest";
import { handleMessage, emptySession, MENU_TEXT, type BotStore, type ProductLite } from "./engine.js";

const catalog: Record<string, ProductLite[]> = {
  groceries: [
    { id: 1, name: "Rice 25kg", price: "400.00", stock: 10 },
    { id: 2, name: "Cooking oil 5L", price: "150.50", stock: 0 },
    { id: 3, name: "Sugar 2kg", price: "60.00", stock: 3 },
  ],
};
function fakeStore(overrides: Partial<BotStore> = {}): BotStore & { placed: unknown[] } {
  const placed: unknown[] = [];
  const all = Object.values(catalog).flat();
  return {
    placed,
    listCategories: async () => [{ slug: "groceries", name: "Groceries" }],
    listProducts: async (slug) => catalog[slug] ?? [],
    searchProducts: async (t) => all.filter((p) => p.name.toLowerCase().includes(t.toLowerCase())),
    getProducts: async (ids) => all.filter((p) => ids.includes(p.id)),
    recentOrders: async () => [{ orderNumber: "ORD-1", status: "processing", total: "550.00", createdAt: new Date() }],
    placeOrder: async (args) => { placed.push(args); return { orderNumber: "ORD-TEST1", total: "550.00" }; },
    ...overrides,
  };
}
const say = (s: ReturnType<typeof emptySession>, store: BotStore, ...msgs: string[]) =>
  msgs.reduce<Promise<string>>(async (prev, m) => { await prev; return handleMessage(s, m, store); }, Promise.resolve(""));

describe("WhatsApp bot", () => {
  it("greets with the menu and states the payment model", async () => {
    const s = emptySession("+260977123456");
    const reply = await handleMessage(s, "hi", fakeStore());
    expect(reply).toBe(MENU_TEXT);
    expect(reply).toMatch(/Cash on Delivery/);
    expect(reply).toMatch(/Airtel Money and MTN MoMo are coming soon/);
  });

  it("runs the full COD flow: shop -> add -> checkout -> address -> contact -> confirm", async () => {
    const s = emptySession("+260977123456"); const store = fakeStore();
    await say(s, store, "hi", "1", "1"); // menu, categories, pick Groceries
    expect(s.state).toBe("products");
    const added = await handleMessage(s, "1", store);
    expect(added).toMatch(/Rice 25kg.*added/s);
    expect(await handleMessage(s, "checkout", store)).toMatch(/Delivery address/);
    expect(await handleMessage(s, "Plot 4, Kabulonga, near Shoprite", store)).toMatch(/Contact number/);
    const summary = await handleMessage(s, "yes", store);
    expect(summary).toMatch(/Total: K550/);
    expect(summary).toMatch(/Cash on Delivery/);
    expect(summary).toMatch(/coming soon/i);
    const done = await handleMessage(s, "confirm", store);
    expect(done).toMatch(/Order placed/);
    expect(done).toMatch(/#ORD-TEST1/);
    expect(store.placed).toHaveLength(1);
    expect(store.placed[0]).toMatchObject({ phone: "+260977123456", address: "Plot 4, Kabulonga, near Shoprite", contactPhone: "+260977123456" });
    expect(s.context.cart).toBeUndefined();
  });

  it("never claims automatic collection or asks for a PIN, in any reply of the flow", async () => {
    const s = emptySession("+260977123456"); const store = fakeStore();
    const replies = [
      ...(await Promise.all([])),
    ];
    for (const m of ["hi", "1", "1", "1", "checkout", "Plot 4, Kabulonga", "yes", "confirm", "help", "track"]) replies.push(await handleMessage(s, m, store) as never);
    for (const r of replies as string[]) {
      expect(r).not.toMatch(/\bpin\b/i);
      expect(r).not.toMatch(/collected automatically/i);
      expect(r).not.toMatch(/dial \*115/i);
      expect(r).not.toMatch(/send money|pay via airtel/i);
    }
  });

  it("hides sold-out items and refuses an empty-cart checkout", async () => {
    const s = emptySession("+260977123456"); const store = fakeStore();
    const list = await say(s, store, "hi", "1", "1");
    expect(list).not.toMatch(/Cooking oil/);
    expect(await handleMessage(emptySession("+260970000000"), "checkout", store)).toMatch(/cart is empty/i);
  });

  it("will not add more than the stock available", async () => {
    const s = emptySession("+260977123456"); const store = fakeStore();
    await say(s, store, "hi", "1", "1"); // listing: Rice(10), Sugar(3)
    await say(s, store, "2", "2", "2"); // 3 sugars
    expect(await handleMessage(s, "2", store)).toMatch(/Only 3/);
  });

  it("re-prompts on bad address and bad phone instead of accepting them", async () => {
    const s = emptySession("+260977123456"); const store = fakeStore();
    await say(s, store, "hi", "1", "1", "1", "checkout");
    expect(await handleMessage(s, "1", store)).toMatch(/full delivery address/);
    expect(await handleMessage(s, "ab", store)).toMatch(/full delivery address/);
    await handleMessage(s, "Plot 4, Kabulonga", store);
    expect(await handleMessage(s, "not a number", store)).toMatch(/does not look right/);
    expect(await handleMessage(s, "0966 123 456", store)).toMatch(/Order summary/);
    expect(s.context.contactPhone).toBe("+260966123456");
  });

  it("surfaces an order failure and lets the buyer retry", async () => {
    const s = emptySession("+260977123456");
    const store = fakeStore({ placeOrder: async () => { throw new Error('Only 1 left of "Rice 25kg" — reduce the quantity'); } });
    await say(s, store, "hi", "1", "1", "1", "checkout", "Plot 4, Kabulonga", "yes");
    const reply = await handleMessage(s, "confirm", store);
    expect(reply).toMatch(/could not place that order/);
    expect(s.state).toBe("confirm");
  });

  it("finds products by typing a word, and tracks orders", async () => {
    const s = emptySession("+260977123456"); const store = fakeStore();
    expect(await handleMessage(s, "rice", store)).toMatch(/Results for "rice"/);
    expect(await handleMessage(s, "track", store)).toMatch(/#ORD-1.*Confirmed/s);
  });

  it("handles empty and non-text input without crashing", async () => {
    expect(await handleMessage(emptySession("+260977123456"), "", fakeStore())).toMatch(/text messages/);
  });
});
