/**
 * Single source of truth for Peza's launch payment model.
 *
 * Launch model: Cash on Delivery (COD) is the ONLY active method.
 * Airtel Money and MTN MoMo are shown as "Coming Soon" and can never be
 * selected or submitted. Web checkout, the order API and the WhatsApp bot
 * all import from here so the wording and rules cannot drift.
 */

export type PaymentMethod = "CASH_ON_DELIVERY" | "AIRTEL" | "MTN" | "ZAMTEL" | "WALLET";

export interface PaymentMethodInfo {
  id: PaymentMethod;
  label: string;
  /** Can a buyer actually pay with it today? */
  enabled: boolean;
  /** Show a "Coming Soon" badge instead of hiding it. */
  comingSoon: boolean;
  /** Listed in the checkout UI at all. */
  visible: boolean;
}

export const PAYMENT_METHODS: readonly PaymentMethodInfo[] = [
  { id: "CASH_ON_DELIVERY", label: "Cash on Delivery", enabled: true, comingSoon: false, visible: true },
  { id: "AIRTEL", label: "Airtel Money", enabled: false, comingSoon: true, visible: true },
  { id: "MTN", label: "MTN MoMo", enabled: false, comingSoon: true, visible: true },
  { id: "ZAMTEL", label: "Zamtel Kwacha", enabled: false, comingSoon: false, visible: false },
  { id: "WALLET", label: "Wallet", enabled: false, comingSoon: false, visible: false },
];

export const DEFAULT_PAYMENT_METHOD: PaymentMethod = "CASH_ON_DELIVERY";
export const COMING_SOON_LABEL = "Coming Soon";

export const COD_EXPLAINER =
  "Pay in Kwacha (K) when your order arrives, after you have seen your goods.";
export const COD_SHORT = "Cash on Delivery";
export const MOBILE_MONEY_NOTE = "Airtel Money and MTN MoMo are coming soon.";

/** Flat delivery fee in Kwacha (the server recomputes totals; this is display only). */
export const SHIPPING_FEE_K = 150;

export function isPaymentMethodEnabled(id: string): boolean {
  return PAYMENT_METHODS.some((m) => m.id === id && m.enabled);
}

export function paymentMethodLabel(id: string): string {
  return PAYMENT_METHODS.find((m) => m.id === id)?.label ?? id;
}

/** Wording for WhatsApp confirmations. Never claims money is collected automatically. */
export const WHATSAPP_PAYMENT_SUMMARY = `Payment: ${COD_SHORT}. ${COD_EXPLAINER}\n${MOBILE_MONEY_NOTE}`;

/** Instruction block for any AI/bot system prompt that talks about payment. */
export const BOT_PAYMENT_RULES = [
  `Orders are ${COD_SHORT} only. ${COD_EXPLAINER}`,
  MOBILE_MONEY_NOTE,
  "Never say money is collected automatically.",
  "Never ask for a mobile money PIN and never ask the buyer to send money to any number.",
  "Never confirm a payment that has not been received.",
].join(" ");
