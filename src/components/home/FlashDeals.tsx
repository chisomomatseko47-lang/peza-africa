import { useState } from "react";
import { Link } from "react-router";
import { Zap, ImageOff, ArrowRight } from "lucide-react";
import ScrollStrip from "@/components/ScrollStrip";
import { useLanguage } from "@/lib/i18n";
import { formatK } from "@/lib/money";

export interface DealProduct {
  id: number;
  name: string;
  price: string | number;
  comparePrice?: string | number | null;
  image?: string | null;
  vendor?: string | null;
  stock?: number | null;
  laybyMonths?: number | null;
}

/** Whole-percent discount, computed in integer ngwee so float noise never shows. */
function discountPercent(price: unknown, compare: unknown): number {
  const p = Math.round(Number(price) * 100);
  const c = Math.round(Number(compare) * 100);
  if (!Number.isFinite(p) || !Number.isFinite(c) || c <= 0 || c <= p) return 0;
  return Math.round(((c - p) * 100) / c);
}

function DealThumb({ src, alt }: { src?: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <div className="grid h-full w-full place-items-center text-peza-brown/35" role="img" aria-label={alt}><ImageOff className="h-7 w-7" aria-hidden /></div>;
  }
  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover" />;
}

function DealCard({ p }: { p: DealProduct }) {
  const off = discountPercent(p.price, p.comparePrice);
  const outOfStock = p.stock != null && p.stock <= 0;
  return (
    <Link
      to={`/product/${p.id}`}
      className="flex h-[118px] w-[272px] shrink-0 snap-start overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.06)] transition active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-peza-orange"
    >
      <div className="relative h-full w-[112px] shrink-0 bg-gradient-to-br from-peza-cream to-peza-cream-dark">
        <DealThumb src={p.image} alt={p.name} />
        <div className="absolute left-1.5 top-1.5 flex flex-col items-start gap-1">
          {off > 0 && <span className="rounded-full bg-gradient-to-r from-peza-orange to-red-500 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">{off}% OFF</span>}
          <span className="rounded-full bg-peza-brown px-2 py-0.5 text-[9px] font-bold text-white">DEAL</span>
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-3">
        <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-slate-800">{p.name}</p>
        <p className="mt-auto text-base font-extrabold tabular-nums text-peza-orange">{formatK(p.price)}</p>
        <div className="flex items-center gap-1.5 text-[10px]">
          {off > 0 && <span className="tabular-nums text-slate-400 line-through">{formatK(p.comparePrice)}</span>}
          {outOfStock ? <span className="font-bold text-red-600">Sold out</span>
            : p.laybyMonths ? <span className="truncate font-semibold text-purple-700">Layby {p.laybyMonths} mo</span>
            : p.vendor ? <span className="truncate text-slate-500">{p.vendor}</span> : null}
        </div>
      </div>
    </Link>
  );
}

/** "Flash Deals": heading, a red-hot strip showing the real best discount, then compact horizontal deal cards. */
export default function FlashDeals({ products, onViewAll }: { products: readonly DealProduct[]; onViewAll: () => void }) {
  const { t } = useLanguage();
  if (!products.length) return null;
  const best = products.reduce((m, p) => Math.max(m, discountPercent(p.price, p.comparePrice)), 0);

  return (
    <section aria-labelledby="home-flash" className="mt-5">
      <div className="mb-2 flex items-center gap-2 px-3 sm:px-4">
        <Zap className="h-5 w-5 shrink-0 fill-amber-400 text-amber-400" aria-hidden />
        <h2 id="home-flash" className="text-lg font-extrabold text-slate-800">{t("home.flash.title")}</h2>
      </div>

      <div className="mx-3 mb-3 flex items-center gap-3 overflow-hidden rounded-xl bg-gradient-to-r from-[#dc2626] via-[#ea580c] to-[#f97316] px-4 py-3 text-white shadow-peza-orange sm:mx-4">
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[13px] font-extrabold uppercase leading-tight tracking-wide sm:text-sm">
            {t("home.flash.strip")}{best > 0 && <> · {t("home.flash.upto")} {best}% {t("home.flash.off")}</>}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-white/85">{t("home.flash.note")}</p>
        </div>
        <button type="button" onClick={onViewAll} className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-lg bg-white px-3 text-[13px] font-bold text-red-600 shadow">
          {t("home.flash.cta")} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>

      <ScrollStrip label={t("home.flash.title")} rowClassName="gap-2.5 px-3 pb-1 sm:px-4">
        {products.slice(0, 12).map((p) => <DealCard key={p.id} p={p} />)}
      </ScrollStrip>
    </section>
  );
}
