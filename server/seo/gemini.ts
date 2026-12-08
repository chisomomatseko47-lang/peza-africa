// Gemini for research and first drafts. Optional: every caller works without it.
// Output is always stored as a draft for a human to approve, with the model name.

type Fetch = typeof fetch;

export const geminiModel = (env: NodeJS.ProcessEnv = process.env) => env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
export const geminiConfigured = (env: NodeJS.ProcessEnv = process.env) => !!env.GEMINI_API_KEY?.trim();

/** Asks for JSON. Returns null on any failure so callers fall back to templates. */
export async function geminiJson<T>(system: string, user: string, opts: { env?: NodeJS.ProcessEnv; fetchImpl?: Fetch; maxTokens?: number; timeoutMs?: number } = {}): Promise<T | null> {
  const env = opts.env ?? process.env;
  const key = env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 15_000);
  try {
    const res = await (opts.fetchImpl ?? fetch)(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel(env))}:generateContent`, {
      method: "POST", signal: ctl.signal,
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: opts.maxTokens ?? 1500, responseMimeType: "application/json" },
      }),
    });
    if (!res.ok) { console.error(`[seo] gemini ${res.status}`); return null; }
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
    return text ? (JSON.parse(text) as T) : null;
  } catch (e) {
    console.error("[seo] gemini failed:", e instanceof Error ? e.message : e);
    return null;
  } finally { clearTimeout(timer); }
}

export const RESEARCH_RULES = `You are a research assistant for Peza, an online marketplace in Zambia (shop.peza.africa). Prices are in Zambian Kwacha (K).
Rules: never invent search volumes, rankings, statistics, reviews, awards or product features. If you don't know a number, leave it out.
Use only facts given to you. Write in clear British English that Zambian shoppers use. Return only the JSON asked for.`;
