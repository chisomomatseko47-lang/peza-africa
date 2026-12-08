import { toWhatsAppId } from "./phone.js";

/** Result of one send attempt. `permanent` failures must never be retried. */
export type SendResult =
  | { ok: true; messageId?: string }
  | { ok: false; permanent: boolean; notConfigured?: boolean; error: string; status?: number };

export interface WhatsAppProvider {
  readonly name: "meta" | "infobip";
  isConfigured(): boolean;
  /** Free-form text. Only delivered inside the buyer's 24-hour service window. */
  sendText(toE164: string, text: string): Promise<SendResult>;
  /** Pre-approved template. Required for business-initiated messages. */
  sendTemplate(toE164: string, templateName: string, params: string[], lang?: string): Promise<SendResult>;
}

const TIMEOUT_MS = 8000;

/** Meta rejects template params with newlines/tabs or long space runs. */
export function sanitizeTemplateParam(value: string): string {
  const cleaned = value.replace(/[\r\n\t]+/g, ", ").replace(/ {2,}/g, " ").trim();
  return (cleaned || "-").slice(0, 900);
}

/** Meta error codes that will never succeed on retry. */
const META_PERMANENT_CODES = new Set([
  131026, // message undeliverable / not a WhatsApp user
  131030, // recipient not in allowed list (test mode)
  131008, // required parameter missing
  131009, // parameter value invalid
  131051, // unsupported message type
  132000, // template param count mismatch
  132005, // template text too long after translation
  132007, // template format violates policy
  132012, // template param format mismatch
  132016, // template disabled
  100, //    invalid parameter
]);

export function classifyMetaError(status: number, code: number | undefined, message: string): SendResult {
  if (status === 429 || code === 130429 || code === 80007) return { ok: false, permanent: false, status, error: `rate_limited: ${message}` };
  if (status >= 500) return { ok: false, permanent: false, status, error: `provider_5xx: ${message}` };
  if (status === 401 || code === 190) return { ok: false, permanent: false, status, error: `auth_error: ${message}` };
  // Template not approved yet, or paused: can start working later, so keep the notification queued.
  if (code === 132001 || code === 132015) return { ok: false, permanent: false, status, error: `template_unavailable: ${message}` };
  if (code !== undefined && META_PERMANENT_CODES.has(code)) return { ok: false, permanent: true, status, error: `code_${code}: ${message}` };
  if (status >= 400) return { ok: false, permanent: true, status, error: `client_error_${status}: ${message}` };
  return { ok: false, permanent: false, status, error: message };
}

interface ApiJson {
  messages?: { id?: string; messageId?: string; status?: { groupName?: string; description?: string } }[];
  messageId?: string;
  status?: { groupName?: string };
  error?: { code?: number; message?: string };
  requestError?: { serviceException?: { text?: string } };
}

async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<{ status: number; json: ApiJson }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = (await res.json().catch(() => ({}))) as ApiJson;
  return { status: res.status, json };
}

// ── Meta WhatsApp Cloud API (canonical provider) ─────────────────────────────
export function createMetaProvider(env: NodeJS.ProcessEnv = process.env): WhatsAppProvider {
  const phoneId = env.META_WA_PHONE_NUMBER_ID;
  const token = env.META_WA_ACCESS_TOKEN;
  const version = env.META_GRAPH_VERSION || "v21.0";
  const url = `https://graph.facebook.com/${version}/${phoneId}/messages`;

  async function send(payload: Record<string, unknown>): Promise<SendResult> {
    if (!phoneId || !token) return { ok: false, permanent: false, notConfigured: true, error: "meta_not_configured" };
    try {
      const { status, json } = await postJson(url, { Authorization: `Bearer ${token}` }, { messaging_product: "whatsapp", ...payload });
      if (status >= 200 && status < 300) return { ok: true, messageId: json?.messages?.[0]?.id };
      return classifyMetaError(status, json?.error?.code, String(json?.error?.message ?? "unknown error"));
    } catch (e) {
      return { ok: false, permanent: false, error: `network: ${e instanceof Error ? e.message : "request failed"}` };
    }
  }

  return {
    name: "meta",
    isConfigured: () => Boolean(phoneId && token),
    sendText: (to, text) => send({ to: toWhatsAppId(to), type: "text", text: { body: text.slice(0, 4000) } }),
    sendTemplate: (to, name, params, lang = "en") =>
      send({
        to: toWhatsAppId(to),
        type: "template",
        template: {
          name,
          language: { code: lang },
          components: params.length ? [{ type: "body", parameters: params.map((p) => ({ type: "text", text: sanitizeTemplateParam(p) })) }] : [],
        },
      }),
  };
}

// ── Infobip (kept behind WHATSAPP_PROVIDER=infobip; untested against live) ───
export function createInfobipProvider(env: NodeJS.ProcessEnv = process.env): WhatsAppProvider {
  const key = env.INFOBIP_API_KEY;
  const base = env.INFOBIP_BASE_URL;
  const from = env.INFOBIP_WHATSAPP_NUMBER;

  async function send(path: string, body: unknown): Promise<SendResult> {
    if (!key || !base || !from) return { ok: false, permanent: false, notConfigured: true, error: "infobip_not_configured" };
    try {
      const { status, json } = await postJson(`https://${base}${path}`, { Authorization: `App ${key}` }, body);
      const group = json?.messages?.[0]?.status?.groupName ?? json?.status?.groupName;
      if (status >= 200 && status < 300 && group !== "REJECTED" && group !== "UNDELIVERABLE") {
        return { ok: true, messageId: json?.messages?.[0]?.messageId ?? json?.messageId };
      }
      const msg = String(json?.messages?.[0]?.status?.description ?? json?.requestError?.serviceException?.text ?? "rejected");
      if (status === 429 || status >= 500) return { ok: false, permanent: false, status, error: `provider_${status}: ${msg}` };
      return { ok: false, permanent: true, status, error: `infobip_${status}: ${msg}` };
    } catch (e) {
      return { ok: false, permanent: false, error: `network: ${e instanceof Error ? e.message : "request failed"}` };
    }
  }

  return {
    name: "infobip",
    isConfigured: () => Boolean(key && base && from),
    sendText: (to, text) => send("/whatsapp/1/message/text", { from, to: toWhatsAppId(to), content: { text: text.slice(0, 4000) } }),
    sendTemplate: (to, name, params, lang = "en") =>
      send("/whatsapp/1/message/template", {
        messages: [{ from, to: toWhatsAppId(to), content: { templateName: name, templateData: { body: { placeholders: params.map(sanitizeTemplateParam) } }, language: lang } }],
      }),
  };
}

/** Provider chosen by WHATSAPP_PROVIDER ("meta" by default). */
export function getProvider(env: NodeJS.ProcessEnv = process.env): WhatsAppProvider {
  return (env.WHATSAPP_PROVIDER || "meta").toLowerCase() === "infobip" ? createInfobipProvider(env) : createMetaProvider(env);
}
