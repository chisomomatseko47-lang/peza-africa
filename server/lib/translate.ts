// Deal-room translation. Uses the optional AI provider (server/lib/ai.ts):
// with no GEMINI_API_KEY the feature reports itself as off and the original
// message is shown, so chat never breaks because translation is unavailable.
import { getAi } from "./ai.js";
import { DEAL_LANGUAGES, type DealLanguage } from "../../shared/trade.js";

export const translationEnabled = () => getAi().isConfigured();

const SYSTEM = `You translate short business chat messages between buyers in Africa and suppliers abroad.
Rules: output ONLY the translation, nothing else. Keep numbers, prices, currency symbols, quantities, units, model numbers, Incoterms (EXW, FOB, CIF, DDP) and names exactly as written. Keep the tone. Never add or remove information.`;

/** Translate one message. Returns null if translation is off or fails (caller keeps the original). */
export async function translateText(text: string, to: DealLanguage): Promise<string | null> {
  const clean = text.trim();
  if (!clean) return null;
  const out = await getAi().generate(SYSTEM, `Translate into ${DEAL_LANGUAGES[to]}:\n\n${clean}`, { maxTokens: 600 });
  return out?.trim() || null;
}
