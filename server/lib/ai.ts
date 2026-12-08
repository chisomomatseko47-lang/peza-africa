// Optional AI provider (Google Gemini) for the career assistant.
//
// PEZA works fully without it: the assistant searches real listings and writes
// its reply from templates. When GEMINI_API_KEY is set, Gemini only rewrites
// that reply in friendlier words, and is given ONLY the listings PEZA already
// found, so it cannot invent vacancies. Any failure falls back silently.

export interface AiProvider {
  readonly name: string;
  isConfigured(): boolean;
  /** Returns null on any failure: callers keep their template answer. */
  generate(system: string, user: string, opts?: { maxTokens?: number }): Promise<string | null>;
}

export function createGeminiProvider(env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): AiProvider {
  const key = env.GEMINI_API_KEY;
  const model = env.GEMINI_MODEL || "gemini-2.5-flash";
  return {
    name: "gemini",
    isConfigured: () => !!key,
    async generate(system, user, opts) {
      if (!key) return null;
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 12_000);
      try {
        const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: "POST",
          signal: ctl.signal,
          headers: { "content-type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [{ text: user }] }],
            generationConfig: { temperature: 0.3, maxOutputTokens: opts?.maxTokens ?? 700 },
          }),
        });
        if (!res.ok) { console.error(`[ai] gemini ${res.status}`); return null; }
        const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
        const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
        return text || null;
      } catch (e) {
        console.error("[ai] gemini failed:", e instanceof Error ? e.message : e);
        return null;
      } finally { clearTimeout(timer); }
    },
  };
}

let provider: AiProvider | null = null;
export function getAi(): AiProvider { return (provider ??= createGeminiProvider()); }
/** Tests only. */
export function setAiForTests(p: AiProvider | null) { provider = p; }

export const ASSISTANT_SYSTEM = `You are the PEZA careers assistant for people in Zambia.
Rules you must follow:
- Use ONLY the listings given to you. Never mention any job, employer, salary, deadline or link that is not in them.
- Refer to listings by their exact title and organisation.
- Never promise a job, never say someone "qualifies" or "will be hired". Say what a listing asks for and how it compares with what the person said.
- Never ask for or suggest paying any fee to apply. Warn that genuine employers do not charge applicants.
- Plain, warm, simple English (Grade 8 reading level). Short paragraphs. No markdown tables.
- Keep the template answer's facts. You may reorder and rephrase. Maximum 180 words.`;
