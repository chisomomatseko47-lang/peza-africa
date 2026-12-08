import { describe, it, expect, vi, afterEach } from "vitest";
import { classifyMetaError, sanitizeTemplateParam, createMetaProvider, getProvider } from "./whatsapp.js";

afterEach(() => vi.restoreAllMocks());

describe("classifyMetaError", () => {
  it("retries rate limits, 5xx and auth problems", () => {
    expect(classifyMetaError(429, undefined, "slow down")).toMatchObject({ permanent: false });
    expect(classifyMetaError(503, undefined, "down")).toMatchObject({ permanent: false });
    expect(classifyMetaError(401, 190, "token")).toMatchObject({ permanent: false });
  });
  it("keeps retrying while a template is unapproved or paused", () => {
    expect(classifyMetaError(404, 132001, "template missing")).toMatchObject({ permanent: false });
    expect(classifyMetaError(400, 132015, "paused")).toMatchObject({ permanent: false });
  });
  it("never retries undeliverable numbers or bad templates", () => {
    expect(classifyMetaError(400, 131026, "undeliverable")).toMatchObject({ permanent: true });
    expect(classifyMetaError(400, 132000, "param count")).toMatchObject({ permanent: true });
    expect(classifyMetaError(400, undefined, "bad")).toMatchObject({ permanent: true });
  });
});

describe("template params", () => {
  it("removes newlines, tabs and long space runs", () => {
    expect(sanitizeTemplateParam("a\nb\t c     d")).toBe("a, b, c d");
    expect(sanitizeTemplateParam("   ")).toBe("-");
  });
});

describe("providers", () => {
  it("reports not-configured instead of throwing", async () => {
    const p = createMetaProvider({} as NodeJS.ProcessEnv);
    expect(p.isConfigured()).toBe(false);
    expect(await p.sendText("+260977123456", "hi")).toMatchObject({ ok: false, notConfigured: true });
  });
  it("defaults to Meta and switches to Infobip by flag", () => {
    expect(getProvider({} as NodeJS.ProcessEnv).name).toBe("meta");
    expect(getProvider({ WHATSAPP_PROVIDER: "infobip" } as unknown as NodeJS.ProcessEnv).name).toBe("infobip");
  });
  it("sends a template with sanitised params and no plus in the number", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ messages: [{ id: "wamid.X" }] }), { status: 200 }));
    const p = createMetaProvider({ META_WA_PHONE_NUMBER_ID: "123", META_WA_ACCESS_TOKEN: "tok" } as unknown as NodeJS.ProcessEnv);
    const r = await p.sendTemplate("+260977123456", "peza_order_vendor_new", ["ORD-1", "line1\nline2"]);
    expect(r).toEqual({ ok: true, messageId: "wamid.X" });
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]!.body));
    expect(body.to).toBe("260977123456");
    expect(body.template.components[0].parameters[1].text).toBe("line1, line2");
  });
  it("classifies a provider 400 with code 131026 as permanent", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ error: { code: 131026, message: "undeliverable" } }), { status: 400 }));
    const p = createMetaProvider({ META_WA_PHONE_NUMBER_ID: "123", META_WA_ACCESS_TOKEN: "tok" } as unknown as NodeJS.ProcessEnv);
    expect(await p.sendText("+260977123456", "x")).toMatchObject({ ok: false, permanent: true });
  });
  it("treats a network failure as retryable", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("ECONNRESET"));
    const p = createMetaProvider({ META_WA_PHONE_NUMBER_ID: "123", META_WA_ACCESS_TOKEN: "tok" } as unknown as NodeJS.ProcessEnv);
    expect(await p.sendText("+260977123456", "x")).toMatchObject({ ok: false, permanent: false });
  });
});
