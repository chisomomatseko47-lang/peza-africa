import { Hono } from "hono";
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import { z } from "zod";
import { db, schema } from "../../db/index.js";
import { getProvider } from "../lib/whatsapp.js";
import { normalizeZambianPhone, maskPhone } from "../lib/phone.js";
import { handleMessage } from "../bot/engine.js";
import { dbStore, loadSession, saveSession, ensureWhatsAppProfile } from "../bot/store.js";

/** Verify Meta's X-Hub-Signature-256 over the RAW request body. */
export function verifyMetaSignature(rawBody: string, header: string | null | undefined, appSecret: string): boolean {
  if (!header || !header.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", appSecret).update(rawBody).digest("hex"), "utf8");
  const given = Buffer.from(header.slice("sha256=".length), "utf8");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const messageSchema = z.object({
  id: z.string().min(1),
  from: z.string().min(5),
  type: z.string(),
  text: z.object({ body: z.string() }).optional(),
});
const webhookSchema = z.object({
  object: z.string(),
  entry: z.array(z.object({ changes: z.array(z.object({ value: z.object({ messages: z.array(messageSchema).optional() }).passthrough() }).passthrough()) }).passthrough()),
}).passthrough();

// Per-instance flood guard (serverless instances are short-lived, so this is a speed bump, not a quota).
const hits = new Map<string, number[]>();
export function rateLimited(key: string, now = Date.now(), limit = 20, windowMs = 60_000): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > limit;
}

export const whatsappRoutes = new Hono();

// Meta webhook verification handshake.
whatsappRoutes.get("/", (c) => {
  const expected = process.env.META_WA_VERIFY_TOKEN;
  if (!expected) return c.json({ error: "Webhook is not configured" }, 503);
  const mode = c.req.query("hub.mode");
  const token = c.req.query("hub.verify_token");
  const challenge = c.req.query("hub.challenge");
  if (mode === "subscribe" && token === expected && challenge) return c.text(challenge, 200);
  return c.json({ error: "Verification failed" }, 403);
});

whatsappRoutes.post("/", async (c) => {
  const appSecret = process.env.META_WA_APP_SECRET;
  if (!appSecret) return c.json({ error: "Webhook is not configured" }, 503);

  const raw = await c.req.text();
  if (!verifyMetaSignature(raw, c.req.header("x-hub-signature-256"), appSecret)) return c.json({ error: "Invalid signature" }, 401);

  let json: unknown;
  try { json = JSON.parse(raw); } catch { return c.json({ error: "Invalid JSON" }, 400); }
  const parsed = webhookSchema.safeParse(json);
  if (!parsed.success) return c.json({ error: "Unexpected payload" }, 400);

  const provider = getProvider();
  for (const entry of parsed.data.entry) {
    for (const change of entry.changes) {
      for (const message of change.value.messages ?? []) {
        try {
          await processInbound(message, provider);
        } catch (e) {
          // Never let one bad message turn into a 500 (Meta would retry the whole batch).
          console.error(`[whatsapp] failed to process message from ${maskPhone(message.from)}:`, e instanceof Error ? e.message : e);
        }
      }
    }
  }
  // Delivery receipts, reactions etc. also land here: acknowledge everything valid.
  return c.json({ ok: true });
});

async function processInbound(message: z.infer<typeof messageSchema>, provider: ReturnType<typeof getProvider>) {
  const phone = normalizeZambianPhone(message.from.startsWith("+") ? message.from : `+${message.from}`) ?? `+${message.from.replace(/\D/g, "")}`;

  // Idempotency: a wamid we have already stored is a duplicate delivery.
  const inserted = await db.insert(schema.waMessages)
    .values({ wamid: message.id, phone, direction: "in", msgType: message.type, body: message.text?.body ?? null, raw: message as unknown as Record<string, unknown> })
    .onConflictDoNothing().returning({ wamid: schema.waMessages.wamid });
  if (!inserted.length) return;

  if (rateLimited(phone)) { console.warn(`[whatsapp] rate limited ${maskPhone(phone)}`); return; }

  const session = await loadSession(phone);
  const reply = message.type === "text" && message.text
    ? await handleMessage(session, message.text.body, dbStore)
    : await handleMessage(session, "", dbStore);

  const profileId = await ensureWhatsAppProfile(phone);
  await saveSession(session, profileId);

  const sent = await provider.sendText(phone, reply);
  if (sent.ok) {
    await db.insert(schema.waMessages).values({ wamid: sent.messageId ?? `out:${randomUUID()}`, phone, direction: "out", msgType: "text", body: reply }).onConflictDoNothing();
  } else {
    console.warn(`[whatsapp] reply to ${maskPhone(phone)} failed: ${sent.error}`);
  }
}
