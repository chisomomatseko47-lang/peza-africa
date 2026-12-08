// PEZA Suppliers Hub: the shared trade vocabulary and the pure money / state
// rules for cross-border B2B sourcing. Used by the server (source of truth)
// and the app (instant previews). No I/O here, so everything is unit-tested.
//
// Money: every amount is handled as integer cents (USD) or ngwee (ZMW) and
// only turned into a decimal string at the edges. Rates are percentages with
// up to 2 decimals (e.g. 16 or 2.5). Never do float maths on display strings.

// ── Vocabulary ───────────────────────────────────────────────────────────────

export const TRADE_CATEGORIES = {
  electronics: "Electronics & accessories",
  solar: "Solar & power",
  fashion: "Fashion & textiles",
  beauty: "Beauty & personal care",
  household: "Household goods",
  hardware: "Hardware & tools",
  auto: "Auto parts",
  machinery: "Machinery",
  agro: "Agro inputs",
  general: "General merchandise",
} as const;
export type TradeCategory = keyof typeof TRADE_CATEGORIES;
export const TRADE_CATEGORY_KEYS = Object.keys(TRADE_CATEGORIES) as [TradeCategory, ...TradeCategory[]];

export const SOURCE_COUNTRIES = ["China", "United Arab Emirates", "Turkey", "India", "South Africa", "United Kingdom", "Germany", "Italy", "United States", "Other"] as const;

export const INCOTERMS = {
  EXW: "EXW: you collect at the factory",
  FOB: "FOB: loaded on the ship at origin port",
  CIF: "CIF: delivered to destination port, freight and insurance paid",
  DDP: "DDP: delivered to you, duties paid",
} as const;
export type Incoterm = keyof typeof INCOTERMS;
export const INCOTERM_KEYS = Object.keys(INCOTERMS) as [Incoterm, ...Incoterm[]];

export const UNITS = ["piece", "set", "pair", "carton", "kg", "metre", "roll", "box"] as const;
export type Unit = (typeof UNITS)[number];

/** Supplier verification tiers, lowest to highest. Each tier needs the evidence of the ones below it. */
export const VERIFICATION_TIERS = {
  unverified: { rank: 0, label: "Not yet verified", short: "Unverified", evidence: "" },
  tier_1_registered: { rank: 1, label: "Registered business", short: "Registered", evidence: "Business registration certificate checked by PEZA" },
  tier_2_exporter: { rank: 2, label: "Verified exporter", short: "Exporter", evidence: "Export licence or customs export record checked by PEZA" },
  tier_3_audited: { rank: 3, label: "Factory audited", short: "Audited", evidence: "On-site or third-party factory audit report checked by PEZA" },
} as const;
export type VerificationTier = keyof typeof VERIFICATION_TIERS;
export const VERIFICATION_TIER_KEYS = Object.keys(VERIFICATION_TIERS) as [VerificationTier, ...VerificationTier[]];
export type RequestableTier = Exclude<VerificationTier, "unverified">;
export const REQUESTABLE_TIERS = ["tier_1_registered", "tier_2_exporter", "tier_3_audited"] as const satisfies readonly RequestableTier[];

export const tierRank = (t: string): number => VERIFICATION_TIERS[t as VerificationTier]?.rank ?? 0;
/** Suppliers at tier 1 or above are visible to buyers and can quote on RFQs. */
export const isTradeVisible = (t: string) => tierRank(t) >= 1;

export const RFQ_STATUSES = ["open", "awarded", "closed", "cancelled"] as const;
export type RfqStatus = (typeof RFQ_STATUSES)[number];
export const QUOTE_STATUSES = ["submitted", "withdrawn", "accepted", "declined"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const DEAL_MESSAGE_KINDS = ["text", "voice", "image", "video", "quote", "system"] as const;
export type DealMessageKind = (typeof DEAL_MESSAGE_KINDS)[number];

/** Languages a deal-room message can be translated into. */
export const DEAL_LANGUAGES = { en: "English", zh: "中文 (Chinese)", ar: "العربية (Arabic)", tr: "Türkçe (Turkish)", fr: "Français", pt: "Português", sw: "Kiswahili" } as const;
export type DealLanguage = keyof typeof DEAL_LANGUAGES;
export const DEAL_LANGUAGE_KEYS = Object.keys(DEAL_LANGUAGES) as [DealLanguage, ...DealLanguage[]];

// ── Money helpers ────────────────────────────────────────────────────────────

/** Parse a non-negative decimal (string or number, max 2 dp used) into integer cents. Invalid → NaN. */
export function cents(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === "") return NaN;
  const str = typeof value === "number" ? (Number.isFinite(value) ? value.toFixed(2) : "x") : value.trim();
  if (!/^-?\d+(\.\d+)?$/.test(str)) return NaN;
  const [w, f = ""] = str.replace("-", "").split(".");
  const c = Number(w) * 100 + Number((f + "00").slice(0, 2));
  return str.startsWith("-") ? -c : c;
}
/** Integer cents → "1234.50". */
export function decimal(c: number): string {
  const neg = c < 0, abs = Math.abs(Math.round(c));
  return `${neg ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
/** Apply a percentage (up to 2 dp, e.g. 16 or 2.5) to cents, rounding half up. */
export function pct(c: number, rate: number): number {
  const bp = Math.round(rate * 100); // basis points of a percent: 16% → 1600
  return Math.round((c * bp) / 10_000);
}
/** "$1,234.50" for supplier prices. Bad input renders "$0.00" rather than "$NaN". */
export function formatUsd(value: string | number | null | undefined): string {
  const c = typeof value === "number" ? Math.round(value * 100) : cents(value ?? "");
  const safe = Number.isFinite(c) ? c : 0;
  const n = Math.abs(safe) / 100;
  return `${safe < 0 ? "-" : ""}$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
/** Integer ngwee → "K1,234.50" (always 2 dp in trade maths so totals reconcile). */
export function formatNgwee(ngwee: number): string {
  const safe = Number.isFinite(ngwee) ? ngwee : 0;
  const n = Math.abs(safe) / 100;
  return `${safe < 0 ? "-" : ""}K${n.toLocaleString("en-ZM", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// ── Tiered wholesale pricing & MOQ ───────────────────────────────────────────

export type PriceTier = { minQty: number; maxQty: number | null; unitPriceUsd: string };

/**
 * Check a supplier's price ladder. Rules:
 * - at least one tier; the first tier starts exactly at the MOQ;
 * - tiers are contiguous (next min = previous max + 1) with no gaps or overlaps;
 * - only the last tier may be open-ended (maxQty null);
 * - unit price is positive and never goes UP as quantity grows.
 * Returns a list of plain-English problems (empty = valid).
 */
export function validateTiers(tiers: PriceTier[], moq: number): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(moq) || moq < 1) errors.push("Minimum order quantity must be a whole number of at least 1.");
  if (tiers.length === 0) return [...errors, "Add at least one price tier."];
  if (tiers.length > 10) errors.push("Use 10 price tiers or fewer.");
  const sorted = [...tiers].sort((a, b) => a.minQty - b.minQty);
  if (sorted[0].minQty !== moq) errors.push(`The first tier must start at the minimum order quantity (${moq}).`);
  let prevPrice = Infinity;
  sorted.forEach((t, i) => {
    const n = i + 1;
    const price = cents(t.unitPriceUsd);
    if (!Number.isInteger(t.minQty) || t.minQty < 1) errors.push(`Tier ${n}: the "from" quantity must be a whole number of at least 1.`);
    if (t.maxQty !== null && (!Number.isInteger(t.maxQty) || t.maxQty < t.minQty)) errors.push(`Tier ${n}: the "to" quantity must be at least the "from" quantity.`);
    if (t.maxQty === null && i !== sorted.length - 1) errors.push(`Tier ${n}: only the last tier can be open-ended.`);
    if (!Number.isFinite(price) || price <= 0) errors.push(`Tier ${n}: enter a unit price above $0.`);
    else if (price > prevPrice) errors.push(`Tier ${n}: the unit price can't be higher than a smaller-quantity tier.`);
    if (Number.isFinite(price)) prevPrice = price;
    const next = sorted[i + 1];
    if (next && t.maxQty !== null && next.minQty !== t.maxQty + 1) errors.push(`Tier ${n + 1} must start at ${t.maxQty + 1}, straight after tier ${n}.`);
  });
  return errors;
}

export type TierQuote =
  | { ok: true; quantity: number; unitPriceUsd: string; totalUsd: string; tierIndex: number; nextTier: { minQty: number; unitPriceUsd: string } | null }
  | { ok: false; reason: "below_moq" | "above_max" | "invalid_quantity" | "no_tiers"; message: string };

/** The unit price and goods total for a quantity, enforcing the MOQ. */
export function priceForQuantity(tiers: PriceTier[], moq: number, quantity: number): TierQuote {
  if (!Number.isInteger(quantity) || quantity < 1) return { ok: false, reason: "invalid_quantity", message: "Enter a whole quantity." };
  if (tiers.length === 0) return { ok: false, reason: "no_tiers", message: "This product has no prices yet. Ask the supplier for a quote." };
  if (quantity < moq) return { ok: false, reason: "below_moq", message: `Minimum order is ${moq}. Add ${moq - quantity} more.` };
  const sorted = [...tiers].sort((a, b) => a.minQty - b.minQty);
  const idx = sorted.findIndex((t) => quantity >= t.minQty && (t.maxQty === null || quantity <= t.maxQty));
  if (idx === -1) return { ok: false, reason: "above_max", message: "That quantity is above the listed tiers. Request a quote for a custom price." };
  const tier = sorted[idx];
  const next = sorted[idx + 1] ?? null;
  return {
    ok: true, quantity, tierIndex: idx,
    unitPriceUsd: decimal(cents(tier.unitPriceUsd)),
    totalUsd: decimal(cents(tier.unitPriceUsd) * quantity),
    nextTier: next ? { minQty: next.minQty, unitPriceUsd: decimal(cents(next.unitPriceUsd)) } : null,
  };
}

/** "From $X" headline: the cheapest unit price on the ladder. */
export function lowestUnitPrice(tiers: PriceTier[]): string | null {
  const c = tiers.map((t) => cents(t.unitPriceUsd)).filter(Number.isFinite);
  return c.length ? decimal(Math.min(...c)) : null;
}

// ── Cartons, volume and chargeable weight ────────────────────────────────────

export type CartonSpec = { unitsPerCarton: number | null; cartonLengthCm: number | null; cartonWidthCm: number | null; cartonHeightCm: number | null; cartonWeightKg: number | null; unitWeightKg: number | null };
export type ShipmentSize = { cartons: number; cbm: number; grossKg: number; volumetricAirKg: number; chargeableAirKg: number };

/** Air freight volumetric divisor (cm³ per kg) used by most carriers. */
export const AIR_VOLUMETRIC_DIVISOR = 6000;

/** Cartons, cubic metres and weights for a quantity. Null when the supplier hasn't given carton details. */
export function shipmentSize(spec: CartonSpec, quantity: number): ShipmentSize | null {
  const { unitsPerCarton: upc, cartonLengthCm: l, cartonWidthCm: w, cartonHeightCm: h } = spec;
  if (!upc || !l || !w || !h || upc < 1 || quantity < 1) return null;
  const cartons = Math.ceil(quantity / upc);
  const cm3 = l * w * h * cartons;
  const perCartonKg = spec.cartonWeightKg ?? (spec.unitWeightKg ? spec.unitWeightKg * upc : null);
  const grossKg = perCartonKg ? round2(perCartonKg * cartons) : spec.unitWeightKg ? round2(spec.unitWeightKg * quantity) : 0;
  const volumetricAirKg = round2(cm3 / AIR_VOLUMETRIC_DIVISOR);
  return { cartons, cbm: round3(cm3 / 1_000_000), grossKg, volumetricAirKg, chargeableAirKg: Math.max(grossKg, volumetricAirKg) };
}
const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

// ── Quotes ───────────────────────────────────────────────────────────────────

export type QuoteMoney = { unitPriceUsd: string; quantity: number; freightUsd: string; insuranceUsd: string };
/** Goods + freight + insurance for a supplier quote, in cents. */
export function quoteTotals(q: QuoteMoney): { goodsCents: number; freightCents: number; insuranceCents: number; totalCents: number } {
  const goodsCents = cents(q.unitPriceUsd) * q.quantity;
  const freightCents = cents(q.freightUsd || "0");
  const insuranceCents = cents(q.insuranceUsd || "0");
  return { goodsCents, freightCents, insuranceCents, totalCents: goodsCents + freightCents + insuranceCents };
}

/** Rank quotes for the comparison table: lowest total first, then fastest lead time. */
export function rankQuotes<T extends QuoteMoney & { leadTimeDays: number }>(quotes: T[]): (T & { totalCents: number; best: boolean; fastest: boolean })[] {
  const withTotals = quotes.map((q) => ({ ...q, totalCents: quoteTotals(q).totalCents }));
  const minTotal = Math.min(...withTotals.map((q) => q.totalCents));
  const minLead = Math.min(...withTotals.map((q) => q.leadTimeDays));
  return withTotals
    .sort((a, b) => a.totalCents - b.totalCents || a.leadTimeDays - b.leadTimeDays)
    .map((q) => ({ ...q, best: q.totalCents === minTotal, fastest: q.leadTimeDays === minLead }));
}

// ── Trade orders & escrow ────────────────────────────────────────────────────

export const ORDER_STATUSES = ["pending_deposit", "in_production", "shipped", "delivered", "disputed", "completed", "cancelled"] as const;
export type TradeOrderStatus = (typeof ORDER_STATUSES)[number];
export const ORDER_STATUS_LABEL: Record<TradeOrderStatus, string> = {
  pending_deposit: "Waiting for deposit",
  in_production: "In production",
  shipped: "Shipped",
  delivered: "Delivered",
  disputed: "In dispute",
  completed: "Completed",
  cancelled: "Cancelled",
};
export type TradeActor = "buyer" | "supplier" | "admin";

export type MilestoneKind = "deposit" | "balance";
export type MilestoneStatus = "awaiting_funds" | "funded" | "released" | "refunded";
export type MilestonePlan = { seq: number; kind: MilestoneKind; label: string; percent: number; amountCents: number };

/**
 * Split an order total into escrow milestones: a deposit that starts
 * production and a balance held until the buyer accepts the goods. The
 * balance takes the rounding remainder so the parts always add up exactly.
 */
export function planMilestones(totalCents: number, depositPercent: number): MilestonePlan[] {
  if (!Number.isInteger(totalCents) || totalCents <= 0) throw new Error("Order total must be above zero");
  if (!Number.isInteger(depositPercent) || depositPercent < 10 || depositPercent > 100) throw new Error("Deposit must be a whole percent between 10 and 100");
  const deposit = pct(totalCents, depositPercent);
  if (depositPercent === 100) return [{ seq: 1, kind: "deposit", label: "Full payment into escrow", percent: 100, amountCents: totalCents }];
  return [
    { seq: 1, kind: "deposit", label: `${depositPercent}% deposit: starts production`, percent: depositPercent, amountCents: deposit },
    { seq: 2, kind: "balance", label: `${100 - depositPercent}% balance: held until you accept the goods`, percent: 100 - depositPercent, amountCents: totalCents - deposit },
  ];
}

type MilestoneState = { kind: MilestoneKind; status: MilestoneStatus };
export type TransitionCheck = { ok: true } | { ok: false; message: string };

/** Who may move an order from one status to another (before milestone checks). */
const TRANSITIONS: Record<TradeOrderStatus, Partial<Record<TradeOrderStatus, TradeActor[]>>> = {
  pending_deposit: { in_production: ["admin"], cancelled: ["buyer", "supplier", "admin"] },
  in_production: { shipped: ["supplier", "admin"], disputed: ["buyer", "supplier"] },
  shipped: { delivered: ["buyer", "admin"], disputed: ["buyer", "supplier"] },
  delivered: { completed: ["buyer", "admin"], disputed: ["buyer"] },
  disputed: { in_production: ["admin"], shipped: ["admin"], delivered: ["admin"], completed: ["admin"], cancelled: ["admin"] },
  completed: {},
  cancelled: {},
};

/** The statuses an actor could move this order to next. */
export function nextStatuses(from: TradeOrderStatus, actor: TradeActor): TradeOrderStatus[] {
  return (Object.entries(TRANSITIONS[from]) as [TradeOrderStatus, TradeActor[]][]).filter(([, who]) => who.includes(actor)).map(([to]) => to);
}

/**
 * The full rule for an order status change, including escrow:
 * - production starts only once the deposit is in escrow (PEZA confirms funds);
 * - goods ship only once the balance is in escrow too, so the buyer is never
 *   asked to pay after the goods have left;
 * - completing releases funds, so everything must be funded first;
 * - disputes and cancellations always need a reason; shipping needs a tracking reference.
 */
export function canTransition(input: { from: TradeOrderStatus; to: TradeOrderStatus; actor: TradeActor; milestones: MilestoneState[]; note?: string | null; trackingRef?: string | null }): TransitionCheck {
  const { from, to, actor, milestones } = input;
  const allowed = TRANSITIONS[from]?.[to];
  if (!allowed) return { ok: false, message: `An order that is "${ORDER_STATUS_LABEL[from]}" can't move to "${ORDER_STATUS_LABEL[to]}".` };
  if (!allowed.includes(actor)) return { ok: false, message: `Only the ${allowed.join(" or ")} can do that.` };
  const funded = (k: MilestoneKind) => milestones.filter((m) => m.kind === k).every((m) => m.status === "funded" || m.status === "released");
  const hasBalance = milestones.some((m) => m.kind === "balance");
  if (to === "in_production" && !funded("deposit")) return { ok: false, message: "The deposit must be confirmed in escrow before production starts." };
  if ((to === "shipped" || to === "delivered" || to === "completed") && (!funded("deposit") || (hasBalance && !funded("balance")))) {
    return { ok: false, message: "The full order amount must be in escrow before the goods ship." };
  }
  if ((to === "disputed" || to === "cancelled") && !input.note?.trim()) return { ok: false, message: "Give a short reason." };
  if (to === "shipped" && from === "in_production" && !input.trackingRef?.trim()) return { ok: false, message: "Add the shipping tracking or bill of lading number." };
  return { ok: true };
}

/** What happens to escrowed money when an order reaches a final state. */
export function settlementFor(to: TradeOrderStatus): "release" | "refund" | null {
  if (to === "completed") return "release";
  if (to === "cancelled") return "refund";
  return null;
}

// ── Landed cost (Zambia import estimate) ─────────────────────────────────────

export type LandedCostInput = {
  quantity: number;
  goodsUsd: string; // supplier price for all units (FOB/EXW value)
  freightUsd: string;
  insuranceUsd: string; // leave "" to estimate with insuranceRatePct
  insuranceRatePct: number; // used only when insuranceUsd is blank: % of (goods + freight)
  fxRate: string; // ZMW per 1 USD
  dutyRatePct: number;
  exciseRatePct: number;
  vatRatePct: number;
  clearingZmw: string; // clearing agent, port/border, ZRA processing fees
  localDeliveryZmw: string;
};

export const LANDED_COST_DEFAULTS = {
  insuranceRatePct: 1,
  dutyRatePct: 25,
  exciseRatePct: 0,
  vatRatePct: 16,
} as const;

/** Customs duty bands in the Zambian tariff, for the quick picker. The HS code decides the real one. */
export const DUTY_BANDS = [0, 5, 15, 25, 40] as const;

export type LandedCostLine = { key: string; label: string; ngwee: number; note?: string };
export type LandedCostResult =
  | { ok: true; cifUsdCents: number; insuranceUsdCents: number; vdpNgwee: number; dutyNgwee: number; exciseNgwee: number; vatNgwee: number; taxesNgwee: number; totalNgwee: number; perUnitNgwee: number; lines: LandedCostLine[] }
  | { ok: false; errors: string[] };

/** ZMW per USD as an exact ratio (rate × 10 000), so conversion stays integer maths. */
function fxToBasis(fx: string): number {
  const s = fx.trim();
  if (!/^\d+(\.\d{1,4})?$/.test(s)) return NaN;
  const [w, f = ""] = s.split(".");
  return Number(w) * 10_000 + Number((f + "0000").slice(0, 4));
}

/**
 * Estimate the landed cost of an import into Zambia:
 *   CIF (USD)   = goods + freight + insurance
 *   VDP (ZMW)   = CIF × exchange rate       (value for duty purposes)
 *   Duty        = VDP × duty rate
 *   Excise      = (VDP + duty) × excise rate        (only some goods)
 *   Import VAT  = (VDP + duty + excise) × VAT rate  (16% standard)
 *   Landed cost = VDP + duty + excise + VAT + clearing + local delivery
 * An estimate for planning: the HS code and ZRA's assessment in ASYCUDA decide the real figures.
 */
export function landedCost(input: LandedCostInput): LandedCostResult {
  const errors: string[] = [];
  const goods = cents(input.goodsUsd), freight = cents(input.freightUsd || "0");
  const insuranceGiven = input.insuranceUsd.trim() !== "";
  const insuranceIn = insuranceGiven ? cents(input.insuranceUsd) : 0;
  const fx = fxToBasis(input.fxRate);
  const clearing = cents(input.clearingZmw || "0"), delivery = cents(input.localDeliveryZmw || "0");
  if (!Number.isInteger(input.quantity) || input.quantity < 1) errors.push("Quantity must be a whole number of at least 1.");
  if (!Number.isFinite(goods) || goods <= 0) errors.push("Enter the goods value in USD.");
  if (!Number.isFinite(freight) || freight < 0) errors.push("Freight must be 0 or more.");
  if (!Number.isFinite(insuranceIn) || insuranceIn < 0) errors.push("Insurance must be 0 or more.");
  if (!Number.isFinite(fx) || fx <= 0) errors.push("Enter today's exchange rate (Kwacha per US dollar).");
  if (!Number.isFinite(clearing) || clearing < 0) errors.push("Clearing fees must be 0 or more.");
  if (!Number.isFinite(delivery) || delivery < 0) errors.push("Local delivery must be 0 or more.");
  for (const [name, r] of [["Insurance rate", input.insuranceRatePct], ["Duty rate", input.dutyRatePct], ["Excise rate", input.exciseRatePct], ["VAT rate", input.vatRatePct]] as const) {
    if (!Number.isFinite(r) || r < 0 || r > 100) errors.push(`${name} must be between 0 and 100%.`);
  }
  if (errors.length) return { ok: false, errors };

  const insurance = insuranceGiven ? insuranceIn : pct(goods + freight, input.insuranceRatePct);
  const cif = goods + freight + insurance;
  const vdp = Math.round((cif * fx) / 10_000);
  const duty = pct(vdp, input.dutyRatePct);
  const excise = pct(vdp + duty, input.exciseRatePct);
  const vat = pct(vdp + duty + excise, input.vatRatePct);
  const total = vdp + duty + excise + vat + clearing + delivery;
  const lines: LandedCostLine[] = [
    { key: "vdp", label: "Value for duty (CIF in Kwacha)", ngwee: vdp, note: `CIF ${formatUsd(decimal(cif))} × ${input.fxRate}` },
    { key: "duty", label: `Customs duty (${input.dutyRatePct}%)`, ngwee: duty },
    ...(excise > 0 ? [{ key: "excise", label: `Excise duty (${input.exciseRatePct}%)`, ngwee: excise }] : []),
    { key: "vat", label: `Import VAT (${input.vatRatePct}%)`, ngwee: vat, note: "On value + duty + excise" },
    { key: "clearing", label: "Clearing & agent fees", ngwee: clearing },
    { key: "delivery", label: "Local delivery", ngwee: delivery },
  ];
  return { ok: true, cifUsdCents: cif, insuranceUsdCents: insurance, vdpNgwee: vdp, dutyNgwee: duty, exciseNgwee: excise, vatNgwee: vat, taxesNgwee: duty + excise + vat, totalNgwee: total, perUnitNgwee: Math.round(total / input.quantity), lines };
}
