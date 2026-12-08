/**
 * Vendor fulfilment rules, kept pure so they can be unit-tested without a DB.
 *
 * Each order_item has its own fulfillment_status so a multi-vendor order can
 * move forward one vendor at a time. The order's own status is a roll-up:
 *   - every item delivered            -> order "delivered"
 *   - every item shipped or delivered -> order "shipped"
 *   - otherwise                       -> unchanged (stays paid/processing)
 */
import type { OutboxInsert } from "./outbox.js";

export const ITEM_STATUSES = ["pending", "packed", "shipped", "delivered", "cancelled"] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const VENDOR_ACTIONS = ["pack", "ship", "deliver"] as const;
export type VendorAction = (typeof VENDOR_ACTIONS)[number];

/** Order statuses in which a vendor is allowed to work on their items. */
export const ACTIONABLE_ORDER_STATUSES = ["paid", "processing", "shipped"] as const;

const FROM: Record<VendorAction, readonly ItemStatus[]> = {
  pack: ["pending"],
  ship: ["pending", "packed"],
  deliver: ["shipped"],
};
const TO: Record<VendorAction, ItemStatus> = { pack: "packed", ship: "shipped", deliver: "delivered" };

export const BUYER_TEMPLATES = {
  shipped: "peza_order_buyer_shipped",
  delivered: "peza_order_buyer_delivered",
} as const;

export function targetStatus(action: VendorAction): ItemStatus {
  return TO[action];
}

export function canApply(action: VendorAction, current: string): boolean {
  return (FROM[action] as readonly string[]).includes(current);
}

/** Why a vendor action is refused, or null when it is allowed. Plain-English for the UI. */
export function refusalReason(args: {
  action: VendorAction;
  orderStatus: string;
  riderAssigned: boolean;
  /** Items from more than one seller (or from PEZA itself): a PEZA rider delivers. */
  isMultiSeller: boolean;
  isCashOnDelivery: boolean;
  cashCollected: boolean;
  myItemStatuses: string[];
}): string | null {
  const { action, orderStatus, riderAssigned, isMultiSeller, isCashOnDelivery, cashCollected, myItemStatuses } = args;
  if (myItemStatuses.length === 0) return "None of the items in this order are yours.";
  if (!(ACTIONABLE_ORDER_STATUSES as readonly string[]).includes(orderStatus)) {
    if (orderStatus === "pending") return "This order hasn't been confirmed yet. Wait for it to move to Processing.";
    return `This order is ${orderStatus} and can't be changed.`;
  }
  if (riderAssigned && action !== "pack") return "A PEZA rider is delivering this order. Mark your items packed so the rider can collect them.";
  if (isMultiSeller && action !== "pack") return "This order has items from other sellers, so a PEZA rider delivers it in one trip. Mark your items packed and the rider will collect them.";
  const blocked = myItemStatuses.filter((s) => !canApply(action, s));
  if (blocked.length === myItemStatuses.length) {
    const label = { pack: "packed", ship: "shipped", deliver: "delivered" }[action];
    return `Your items can't be marked ${label} from "${myItemStatuses[0]}".`;
  }
  if (action === "deliver" && isCashOnDelivery && !cashCollected) return "Confirm you've received the payment before marking this delivered.";
  return null;
}

/** New order status after item changes, or null when it should stay as it is. Never moves backwards. */
export function rollupOrderStatus(currentOrderStatus: string, itemStatuses: string[]): "shipped" | "delivered" | null {
  const live = itemStatuses.filter((s) => s !== "cancelled");
  if (live.length === 0) return null;
  if (live.every((s) => s === "delivered")) return currentOrderStatus === "delivered" ? null : "delivered";
  if (live.every((s) => s === "shipped" || s === "delivered")) {
    return currentOrderStatus === "shipped" || currentOrderStatus === "delivered" ? null : "shipped";
  }
  return null;
}

/** Overall status of one vendor's share of an order: the least-advanced live item. */
export function vendorShareStatus(itemStatuses: string[]): ItemStatus {
  const order: ItemStatus[] = ["pending", "packed", "shipped", "delivered"];
  const live = itemStatuses.filter((s) => s !== "cancelled");
  if (live.length === 0) return "cancelled";
  let min = order.length - 1;
  for (const s of live) min = Math.min(min, Math.max(order.indexOf(s as ItemStatus), 0));
  return order[min];
}

/** WhatsApp message to the buyer when the whole order changes status. */
export function buyerStatusNotice(args: {
  orderId: number;
  orderNumber: string;
  total: string;
  newStatus: "shipped" | "delivered";
  buyerPhone: string | null;
  isCashOnDelivery: boolean;
}): OutboxInsert {
  const { orderId, orderNumber, total, newStatus, buyerPhone, isCashOnDelivery } = args;
  const amount = `K${Number(total).toLocaleString("en-ZM", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  const shippedText = isCashOnDelivery
    ? `Your Peza order ${orderNumber} is on the way. Please have ${amount} ready to pay on delivery.`
    : `Your Peza order ${orderNumber} is on the way.`;
  const deliveredText = `Your Peza order ${orderNumber} has been delivered. Thank you for shopping with Peza!`;
  return {
    orderId,
    recipientRole: "buyer",
    recipientPhone: buyerPhone,
    templateName: BUYER_TEMPLATES[newStatus],
    templateParams: { params: [orderNumber, amount], fallbackText: newStatus === "shipped" ? shippedText : deliveredText },
  };
}

/**
 * Delivery rule: one seller -> that seller may deliver and collects the full
 * order total (items + delivery fee). Several sellers, or any PEZA-stocked item
 * (no vendor) -> a PEZA rider collects from each seller and delivers once, and
 * the delivery fee is the rider's.
 */
export function isMultiSellerOrder(vendorIds: (string | null)[]): boolean {
  if (vendorIds.length === 0) return false;
  if (vendorIds.some((v) => v === null)) return true;
  return new Set(vendorIds).size > 1;
}

/** A rider may only claim once every seller has packed. PEZA-stocked items (no vendor) are packed by ops and never block. */
export function readyForPickup(items: { fulfillmentStatus: string; vendorId: string | null }[]): boolean {
  return items.every((i) => i.vendorId === null || i.fulfillmentStatus !== "pending");
}
