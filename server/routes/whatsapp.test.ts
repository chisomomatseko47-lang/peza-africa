import { describe, it, expect, beforeEach, vi } from "vitest";
import { createHmac } from "node:crypto";

vi.mock("../bot/store.js", () => ({ dbStore: {}, loadSession: vi.fn(), saveSession: vi.fn(), ensureWhatsAppProfile: vi.fn() }));
vi.mock("../../db/index.js", () => ({ db: {}, schema: {} }));

const { whatsappRoutes, verifyMetaSignature, rateLimited } = await import("./whatsapp.js");

const SECRET = "test-app-secret";
const sign = (body: string, secret = SECRET) => "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
const post = (body: string, headers: Record<string, string> = {}) =>
  whatsappRoutes.request("/", { method: "POST", body, headers: { "content-type": "application/json", ...headers } });

describe("verifyMetaSignature", () => {
  it("accepts a correct signature and rejects wrong, missing and malformed ones", () => {
    const body = '{"a":1}';
    expect(verifyMetaSignature(body, sign(body), SECRET)).toBe(true);
    expect(verifyMetaSignature(body, sign(body, "other"), SECRET)).toBe(false);
    expect(verifyMetaSignature(body, null, SECRET)).toBe(false);
    expect(verifyMetaSignature(body, "sha256=zz", SECRET)).toBe(false);
    expect(verifyMetaSignature(body + " ", sign(body), SECRET)).toBe(false);
  });
});

describe("rate limiting", () => {
  it("allows 20 per minute per phone then limits", () => {
    const t = 1_000_000;
    const results = Array.from({ length: 22 }, () => rateLimited("+260970000001", t));
    expect(results.slice(0, 20).every((r) => r === false)).toBe(true);
    expect(results[20]).toBe(true);
    expect(rateLimited("+260970000001", t + 61_000)).toBe(false);
  });
});

describe("GET /whatsapp (verification handshake)", () => {
  beforeEach(() => { delete process.env.META_WA_VERIFY_TOKEN; });
  it("returns 503 when not configured", async () => {
    expect((await whatsappRoutes.request("/?hub.mode=subscribe&hub.verify_token=x&hub.challenge=1")).status).toBe(503);
  });
  it("echoes the challenge for the right token and 403s otherwise", async () => {
    process.env.META_WA_VERIFY_TOKEN = "verify-me";
    const ok = await whatsappRoutes.request("/?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345");
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("12345");
    expect((await whatsappRoutes.request("/?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1")).status).toBe(403);
  });
});

describe("POST /whatsapp", () => {
  beforeEach(() => { process.env.META_WA_APP_SECRET = SECRET; });
  it("503 when the app secret is not configured (fail closed)", async () => {
    delete process.env.META_WA_APP_SECRET;
    expect((await post("{}")).status).toBe(503);
  });
  it("401 for a missing or bad signature", async () => {
    expect((await post("{}")).status).toBe(401);
    expect((await post("{}", { "x-hub-signature-256": sign("{}", "wrong") })).status).toBe(401);
  });
  it("400 for invalid JSON (with a valid signature)", async () => {
    const body = "{not json";
    expect((await post(body, { "x-hub-signature-256": sign(body) })).status).toBe(400);
  });
  it("400 for a payload that is not a WhatsApp webhook", async () => {
    const body = JSON.stringify({ hello: "world" });
    expect((await post(body, { "x-hub-signature-256": sign(body) })).status).toBe(400);
  });
  it("200 for a valid event with no messages (e.g. delivery receipt)", async () => {
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { statuses: [{ id: "x" }] } }] }] });
    const res = await post(body, { "x-hub-signature-256": sign(body) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
