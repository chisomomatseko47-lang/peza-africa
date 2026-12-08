import { db, schema } from "../../db/index.js";

/** One published price. `item` + `category` identify the row that gets replaced. */
export interface PriceRow { category: "commodities" | "inputs" | "fuel" | "currency"; item: string; value: number; price: string; source: string; asOf: Date }

const kwacha = (n: number) => `K${n.toFixed(2)}`;

async function get(url: string): Promise<Response> {
  const res = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} returned ${res.status}`);
  return res;
}

/** Pump prices from the counters on the Energy Regulation Board home page. */
export function parseErbFuel(html: string, asOf: Date): PriceRow[] {
  return ([["PETROL", "Petrol (per litre)"], ["DIESEL", "Diesel (per litre)"], ["KEROSENE", "Paraffin (per litre)"]] as const).map(([label, item]) => {
    // Stay inside this counter: never read the next one's number.
    const match = html.match(new RegExp(`counter-title">\\s*${label}\\s*<(?:(?!counter-title)[\\s\\S])*?data-to-value="([\\d.]+)"`, "i"));
    const value = Number(match?.[1]);
    // A redesign or typo must not publish a nonsense price.
    if (!(value >= 5 && value <= 200)) throw new Error(`ERB page has no usable ${label} price`);
    return { category: "fuel", item, value, price: kwacha(value), source: "ERB", asOf };
  });
}

/** Kwacha per unit, from the CC0-licensed daily currency-api dataset. */
export function parseRates(body: unknown): PriceRow[] {
  const { date, usd } = (body ?? {}) as { date?: string; usd?: Record<string, number> };
  const asOf = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(asOf.getTime())) throw new Error("Exchange rates have no date");
  return (["usd", "zar", "gbp"] as const).map((code) => {
    const value = Number(usd?.zmw) / (code === "usd" ? 1 : Number(usd?.[code]));
    if (!(value > 0 && Number.isFinite(value))) throw new Error(`No ${code} exchange rate`);
    return { category: "currency", item: `${code.toUpperCase()}/ZMW`, value, price: kwacha(value), source: "Currency-API", asOf };
  });
}

/**
 * The Food Reserve Agency announces these once a season and has no price feed.
 * They are what FRA pays farmers, not retail prices. Update when a new season's
 * prices are announced.
 */
const FRA_ANNOUNCED = new Date("2026-07-24T00:00:00Z");
export const fraPrices: PriceRow[] = [
  { category: "commodities", item: "Maize (50kg)", value: 347, price: "K347.00", source: "FRA 2026 buying price", asOf: FRA_ANNOUNCED },
  { category: "commodities", item: "Paddy rice (40kg)", value: 300, price: "K300.00", source: "FRA 2026 buying price", asOf: FRA_ANNOUNCED },
];

/**
 * Nutri Feeds has no price feed. These are its Lusaka prices effective 3 Nov 2026,
 * as listed at https://agrizambia.com/nutri-feeds-price-list-zambia/. Update by hand.
 */
export const feedPrices: PriceRow[] = ([
  ["Broiler starter feed (50kg)", 626],
  ["Broiler grower feed (50kg)", 598],
  ["Broiler finisher feed (50kg)", 582],
  ["Layer mash (50kg)", 465],
  ["Village chicken feed (25kg)", 217],
  ["Pig grower pellets (50kg)", 462],
] as const).map(([item, value]) => ({ category: "inputs", item, value, price: kwacha(value), source: "Nutri Feeds, Lusaka", asOf: new Date("2026-11-03T00:00:00Z") }));

/** Movement since the last published price; sample rows (no source) don't count. */
export function movement(value: number, previous?: { price: string; change: string; isUp: boolean | null; source: string | null }): { change: string; isUp: boolean | null } {
  const before = previous?.source ? Number(previous.price.replace(/[^\d.]/g, "")) : 0;
  if (!previous || !before) return { change: "", isUp: null };
  // Saved prices are rounded to ngwee, so compare like with like.
  const percent = ((Number(value.toFixed(2)) - before) / before) * 100;
  // Unchanged: keep showing the last real movement.
  if (Math.abs(percent) < 0.05) return { change: previous.change, isUp: previous.isUp };
  return { change: `${percent > 0 ? "+" : ""}${percent.toFixed(1)}%`, isUp: percent > 0 };
}

/** Refresh every price. A source that fails keeps its last good prices. */
export async function syncMarketPrices({ dryRun = false } = {}) {
  const results = await Promise.allSettled([
    get("https://www.erb.org.zm/").then(async (r) => parseErbFuel(await r.text(), new Date())),
    get("https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json").then(async (r) => parseRates(await r.json())),
  ]);
  const rows = [...fraPrices, ...feedPrices, ...results.flatMap((r) => (r.status === "fulfilled" ? r.value : []))];
  const errors = results.flatMap((r) => (r.status === "rejected" ? [r.reason instanceof Error ? r.reason.message : String(r.reason)] : []));
  if (errors.length) console.error("[market-prices]", errors.join("; "));
  if (dryRun) return { updated: 0, errors, rows };

  const existing = await db.select().from(schema.marketPrices);
  for (const row of rows) {
    const previous = existing.find((p) => p.category === row.category && p.item === row.item && !p.market);
    const set = { price: row.price, ...movement(row.value, previous), unit: "ZMW", source: row.source, updatedAt: row.asOf };
    await db.insert(schema.marketPrices).values({ category: row.category, item: row.item, market: "", ...set })
      .onConflictDoUpdate({ target: [schema.marketPrices.category, schema.marketPrices.item, schema.marketPrices.market], set });
  }
  return { updated: rows.length, errors };
}
