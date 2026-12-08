import { sql } from "drizzle-orm";
import { schema } from "../../db/index.js";

/**
 * A product shoppers (web and WhatsApp) may see and buy: the listing is active,
 * and it is either PEZA's own stock or belongs to an approved seller.
 */
export const visibleProduct = sql`(${schema.products.isActive} and (${schema.products.vendorId} is null or exists (select 1 from profiles sp where sp.id = ${schema.products.vendorId} and sp.seller_status = 'approved')))`;

export const SELLER_STATUSES = ["pending", "approved", "rejected", "suspended"] as const;
export type SellerStatus = (typeof SELLER_STATUSES)[number];

/** Admin decisions on a seller, and which current statuses each one is allowed from. */
export const SELLER_DECISIONS = {
  approve: { from: ["pending", "rejected"], to: "approved" },
  reject: { from: ["pending"], to: "rejected" },
  suspend: { from: ["approved"], to: "suspended" },
  reinstate: { from: ["suspended"], to: "approved" },
} as const satisfies Record<string, { from: readonly SellerStatus[]; to: SellerStatus }>;
export type SellerDecision = keyof typeof SELLER_DECISIONS;

export function sellerDecisionAllowed(decision: SellerDecision, current: string | null): boolean {
  return current !== null && (SELLER_DECISIONS[decision].from as readonly string[]).includes(current);
}
