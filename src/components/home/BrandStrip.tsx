import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight } from "lucide-react";
import ScrollStrip from "@/components/ScrollStrip";
import { useLanguage } from "@/lib/i18n";

export interface Brand {
  name: string;
  /** simpleicons.org slug; omit for brands without a published mark. */
  icon?: string;
  /** Hex colour without '#'. */
  color?: string;
  local?: boolean;
  /** The icon is the brand's full wordmark: show it alone, wider, with no text beside it. */
  wordmark?: boolean;
}

/** Each brand appears exactly once. Global names first, then Zambian and regional brands (flag = Zambian-owned). */
export const POPULAR_BRANDS: readonly Brand[] = [
  { name: "Apple", icon: "apple", color: "000000" },
  { name: "Google", icon: "google", color: "4285F4" },
  { name: "Nike", icon: "nike", color: "111111" },
  { name: "Adidas", icon: "adidas", color: "000000" },
  { name: "Samsung", icon: "samsung", color: "1428A0", wordmark: true },
  { name: "Huawei", icon: "huawei", color: "FF0000" },
  { name: "Tecno" },
  { name: "itel" },
  { name: "Hisense" },
  { name: "LG", icon: "lg", color: "A50034" },
  { name: "Sony", icon: "sony", color: "000000", wordmark: true },
  { name: "HP", icon: "hp", color: "0096D6" },
  { name: "Lenovo", icon: "lenovo", color: "E2231A" },
  { name: "Philips", icon: "philips", color: "0066A1", wordmark: true },
  { name: "Toyota", icon: "toyota", color: "EB0A1E" },
  { name: "Zambeef", local: true },
  { name: "Trade Kings", local: true },
  { name: "Zamtel", local: true },
  { name: "MTN" },
  { name: "Airtel" },
] as const;

function BrandMark({ brand, onFail }: { brand: Brand; onFail?: () => void }) {
  const [failed, setFailed] = useState(false);
  if (!brand.icon || failed) {
    return (
      <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-peza-cream text-[11px] font-extrabold text-peza-brown">
        {brand.name.charAt(0).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      src={`https://cdn.simpleicons.org/${brand.icon}/${brand.color ?? "3E2723"}`}
      alt=""
      aria-hidden
      loading="lazy"
      onError={() => { setFailed(true); onFail?.(); }}
      className={brand.wordmark ? "h-4 w-[84px] shrink-0 object-contain" : "h-5 w-5 shrink-0 object-contain"}
    />
  );
}

/** One horizontal "Popular Brands" strip of uniformly framed pills (no looping duplicates). */
export default function BrandStrip({ brands = POPULAR_BRANDS }: { brands?: readonly Brand[] }) {
  const { t } = useLanguage();
  return (
    <section aria-labelledby="home-brands" className="mt-2">
      <div className="mb-2 flex items-center gap-1.5 px-3 sm:px-4">
        <h2 id="home-brands" className="text-[13px] font-extrabold uppercase tracking-wide text-slate-800">{t("home.brands.title")}</h2>
        <span aria-hidden className="text-slate-400">·</span>
        <Link to="/shop" className="inline-flex min-h-[36px] items-center gap-1 text-[13px] font-semibold text-slate-500 hover:text-peza-orange">{t("home.view_all")} <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>
      </div>
      <ScrollStrip label={t("home.brands.title")} rowClassName="gap-2 px-3 sm:px-4">
        {brands.map((brand) => <BrandPill key={brand.name} brand={brand} />)}
      </ScrollStrip>
    </section>
  );
}

function BrandPill({ brand }: { brand: Brand }) {
  // A wordmark that fails to load falls back to the normal initial + name layout.
  const [wordmarkFailed, setWordmarkFailed] = useState(false);
  const showWordmark = brand.wordmark && brand.icon && !wordmarkFailed;
  return (
          <Link
            to={`/shop?q=${encodeURIComponent(brand.name)}`}
            aria-label={brand.name}
            className="inline-flex h-11 min-w-[96px] shrink-0 snap-start items-center justify-center gap-2 rounded-full border border-slate-200 bg-white px-4 text-[14px] font-semibold text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition hover:border-peza-orange/50 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-peza-orange"
          >
            {showWordmark ? (
              <BrandMark brand={brand} onFail={() => setWordmarkFailed(true)} />
            ) : (
              <>
                <BrandMark brand={{ ...brand, wordmark: false }} />
                <span className="whitespace-nowrap">{brand.name}</span>
              </>
            )}
            {brand.local && <span aria-hidden className="text-[11px]">🇿🇲</span>}
          </Link>
  );
}
