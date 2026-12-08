/**
 * One Kwacha formatter for the whole storefront.
 * - Always "K" (never $), always en-ZM grouping so every browser prints the same thing.
 * - Missing / NaN / non-numeric values render as "K0" instead of "KNaN".
 * - Whole kwacha show no decimals; fractions show up to 2 places.
 */
export function formatK(value: unknown, opts: { decimals?: number } = {}): string {
  const n = typeof value === "number" ? value : Number(value);
  const safe = Number.isFinite(n) ? n : 0;
  const decimals = opts.decimals;
  const text = Math.abs(safe).toLocaleString("en-ZM", {
    minimumFractionDigits: decimals ?? 0,
    maximumFractionDigits: decimals ?? 2,
  });
  return `${safe < 0 ? "-" : ""}K${text}`;
}
