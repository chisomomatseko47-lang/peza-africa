import { sql, eq } from "drizzle-orm";
import { db as defaultDb, schema } from "../../db/index.js";
import { normalizeZambianPhone, maskPhone } from "./phone.js";
import { getProvider, type WhatsAppProvider, type SendResult } from "./whatsapp.js";

export const TEMPLATES = {
  vendorNewOrder: "peza_order_vendor_new",
  buyerConfirm: "peza_order_buyer_confirm",
  opsAlert: "peza_order_ops_alert",
} as const;

export type Recipient = { role: "buyer" | "vendor" | "ops"; phone: string | null };
export type OutboxInsert = typeof schema.notificationOutbox.$inferInsert;

/** Minutes to wait before retry N (1-based). */
export function backoffMinutes(attempt: number): number {
  const steps = [1, 5, 15, 60, 240];
  return steps[Math.min(Math.max(attempt, 1), steps.length) - 1];
}

export interface OrderForNotice {
  id: number;
  orderNumber: string;
  total: string;
  deliveryAddress: string;
  deliveryPhone: string;
}
export interface LineForNotice { productName: string; quantity: number; total: string; vendorPhone: string | null }

const k = (n: string | number) => `K${Number(n).toLocaleString("en-ZM", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/**
 * Pure: decide who gets which template for a new order.
 * - Each vendor phone gets one message with only its own lines.
 * - Lines with no vendor phone go to the ops number so nobody is left un-notified.
 * - Buyer gets a confirmation (web orders only; WhatsApp buyers are answered in-chat).
 */
export function buildOrderNotifications(args: {
  order: OrderForNotice;
  lines: LineForNotice[];
  buyerPhone: string | null;
  opsPhone: string | null;
  notifyBuyer: boolean;
}): OutboxInsert[] {
  const { order, lines, buyerPhone, opsPhone, notifyBuyer } = args;
  const rows: OutboxInsert[] = [];

  const groups = new Map<string, LineForNotice[]>();
  for (const line of lines) {
    const key = line.vendorPhone ?? opsPhone ?? "";
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  for (const [phone, group] of groups) {
    const role = phone && phone === opsPhone && !group.some((g) => g.vendorPhone) ? "ops" : "vendor";
    const items = group.map((g) => `${g.productName} x${g.quantity}`).join("; ");
    const groupTotal = group.reduce((s, g) => s + Number(g.total), 0);
    rows.push({
      orderId: order.id,
      recipientRole: role,
      recipientPhone: phone || null,
      templateName: role === "ops" ? TEMPLATES.opsAlert : TEMPLATES.vendorNewOrder,
      templateParams: {
        params: [order.orderNumber, items, order.deliveryAddress, k(groupTotal), order.deliveryPhone || "-"],
        fallbackText: `New Peza order ${order.orderNumber}: ${items}. Total ${k(groupTotal)}. Deliver to ${order.deliveryAddress}. Cash on Delivery.`,
      },
    });
  }

  if (notifyBuyer) {
    rows.push({
      orderId: order.id,
      recipientRole: "buyer",
      recipientPhone: buyerPhone,
      templateName: TEMPLATES.buyerConfirm,
      templateParams: {
        params: [order.orderNumber, k(order.total), "Cash on Delivery"],
        fallbackText: `Your Peza order ${order.orderNumber} is confirmed. Total ${k(order.total)}. Pay cash on delivery.`,
      },
    });
  }

  // Also alert ops about every order when vendors were notified directly.
  if (opsPhone && !rows.some((r) => r.recipientPhone === opsPhone)) {
    rows.push({
      orderId: order.id,
      recipientRole: "ops",
      recipientPhone: opsPhone,
      templateName: TEMPLATES.opsAlert,
      templateParams: {
        params: [order.orderNumber, lines.map((l) => `${l.productName} x${l.quantity}`).join("; "), order.deliveryAddress, k(order.total), order.deliveryPhone || "-"],
      },
    });
  }
  return rows;
}

/** Insert rows; duplicates (same order/role/phone/template) are ignored. */
export async function enqueue(tx: Pick<typeof defaultDb, "insert">, rows: OutboxInsert[]) {
  if (!rows.length) return;
  await tx.insert(schema.notificationOutbox).values(rows).onConflictDoNothing();
}

export interface BatchResult { processed: number; sent: number; failed: number; dead: number; remaining: number }

type ClaimedRow = {
  id: string; order_id: number | null; recipient_role: string; recipient_phone: string | null;
  template_name: string; template_params: { params?: string[] } | null; attempts: number; max_attempts: number;
};

/** Pure: what to write back after one send attempt. */
export function nextState(result: SendResult, attempts: number, maxAttempts: number, now = new Date()) {
  if (result.ok) return { status: "sent" as const, lastError: null, nextAttemptAt: now, attempts, messageId: result.messageId ?? null };
  if (result.notConfigured) {
    // Provider not set up yet: keep the row, do not burn an attempt.
    return { status: "failed" as const, lastError: result.error, nextAttemptAt: new Date(now.getTime() + 15 * 60_000), attempts: Math.max(attempts - 1, 0), messageId: null };
  }
  if (result.permanent || attempts >= maxAttempts) {
    return { status: "dead" as const, lastError: result.error, nextAttemptAt: now, attempts, messageId: null };
  }
  return { status: "failed" as const, lastError: result.error, nextAttemptAt: new Date(now.getTime() + backoffMinutes(attempts) * 60_000), attempts, messageId: null };
}

export async function processBatch(opts: { db?: typeof defaultDb; provider?: WhatsAppProvider; batchSize?: number } = {}): Promise<BatchResult> {
  const db = opts.db ?? defaultDb;
  const provider = opts.provider ?? getProvider();
  const size = opts.batchSize ?? 20;
  const claimed = (await db.execute(sql`select * from public.claim_notification_batch(${size})`)) as unknown as ClaimedRow[];
  const out: BatchResult = { processed: 0, sent: 0, failed: 0, dead: 0, remaining: 0 };

  for (const row of claimed) {
    out.processed++;
    const phone = normalizeZambianPhone(row.recipient_phone);
    let result: SendResult;
    if (!phone) {
      result = { ok: false, permanent: true, error: "invalid_phone" };
    } else {
      result = await provider.sendTemplate(phone, row.template_name, row.template_params?.params ?? []);
    }
    const next = nextState(result, row.attempts, row.max_attempts);
    await db.update(schema.notificationOutbox).set({
      status: next.status, lastError: next.lastError, nextAttemptAt: next.nextAttemptAt, attempts: next.attempts,
      providerMessageId: next.messageId, lockedAt: null, updatedAt: new Date(), sentAt: next.status === "sent" ? new Date() : null,
    }).where(eq(schema.notificationOutbox.id, row.id));
    if (next.status === "sent") out.sent++; else if (next.status === "dead") out.dead++; else out.failed++;
    if (next.status !== "sent") console.warn(`[outbox] ${row.id} ${row.template_name} -> ${next.status} (${maskPhone(phone)}): ${next.lastError}`);
  }

  const [rem] = (await db.execute(sql`select count(*)::int as n from public.notification_outbox where status in ('pending','failed')`)) as unknown as { n: number }[];
  out.remaining = rem?.n ?? 0;
  return out;
}

/** Best-effort immediate send after an order commits. Never throws, never blocks longer than `timeoutMs`. */
export async function dispatchNow(timeoutMs = 3000): Promise<void> {
  try {
    await Promise.race([processBatch({ batchSize: 20 }), new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))]);
  } catch (e) {
    console.error("[outbox] immediate dispatch failed:", e instanceof Error ? e.message : e);
  }
}
