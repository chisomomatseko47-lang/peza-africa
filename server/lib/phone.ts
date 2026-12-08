import { parsePhoneNumberFromString } from "libphonenumber-js";

/**
 * Normalise a Zambian (or other valid international) phone number to E.164.
 * Accepts: 097xxxxxxx, 97xxxxxxx, 26097xxxxxxx, +26097xxxxxxx, with spaces/dashes.
 * Returns null when the number is missing or not valid. Never throws.
 */
export function normalizeZambianPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  const digits = trimmed.replace(/\D/g, "");
  let candidate: string;
  if (trimmed.startsWith("+")) candidate = `+${digits}`;
  else if (digits.startsWith("260") && digits.length === 12) candidate = `+${digits}`;
  else if (digits.startsWith("00")) candidate = `+${digits.slice(2)}`;
  else candidate = trimmed;

  try {
    const parsed = parsePhoneNumberFromString(candidate, "ZM");
    if (!parsed || !parsed.isValid()) return null;
    return parsed.number;
  } catch {
    return null;
  }
}

/** Mask for logs: keep the country prefix and last 3 digits. */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "(none)";
  if (phone.length <= 6) return "***";
  return `${phone.slice(0, 4)}***${phone.slice(-3)}`;
}

/** Meta Cloud API wants digits only (no plus). */
export function toWhatsAppId(e164: string): string {
  return e164.replace(/^\+/, "");
}
