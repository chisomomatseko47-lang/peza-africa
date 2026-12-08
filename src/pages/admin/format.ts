import { useEffect, useState } from "react";
import { formatDistanceToNowStrict, format } from "date-fns";
import { formatK } from "@/lib/money";

export const k = (v: unknown) => formatK(v);
export const ago = (d: Date | string | null | undefined) => (d ? formatDistanceToNowStrict(new Date(d), { addSuffix: true }) : "—");
export const when = (d: Date | string | null | undefined) => (d ? format(new Date(d), "d MMM yyyy, HH:mm") : "—");
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/** Debounced value, for search boxes. */
export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export function waLink(phone?: string | null) {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "").replace(/^0/, "260");
  return `https://wa.me/${digits}`;
}
