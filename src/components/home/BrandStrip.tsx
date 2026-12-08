import { useState } from "react";
import { Link } from "react-router";
import ScrollStrip from "@/components/ScrollStrip";
import { useLanguage } from "@/lib/i18n";

export interface Brand {
  name: string;
  /** simpleicons.org slug; omit for brands without a published mark. */
  icon?: string;
  /** Hex colour without '#'. */
  color?: string;
  local?: boolean;
}

/** Each brand appears exactly once. Global names first, then Zambian and regional brands (flag = Zambian-owned). */
export const POPULAR_BRANDS: readonly Brand[] = [
  { name: "Samsung", icon: "samsung", color: "1428A0" },
  { name: "Apple", icon: "apple", color: "000000" },
  { name: "Huawei", icon: "huawei", color: "FF0000" },
  { name: "Tecno" },
  { name: "itel" },
  { name: "Hisense" },
  { name: "LG", icon: "lg", color: "A50034" },
  { name: "Sony", icon: "sony", color: "000000" },
  { name: "HP", icon: "hp", color: "0096D6" },
  { name: "Lenovo", icon: "lenovo", color: "E2231A" },
  { name: "Philips", icon: "philips", color: "0066A1" },
  { name: "Bosch", icon: "bosch", color: "E20015" },
  { name: "Toyota", icon: "toyota", color: "EB0A1E" },
  { name: "Nike", icon: "nike", color: "111111" },
  { name: "Adidas", icon: "adidas", color: "000000" },
  { name: "Zambeef", local: true },
  { name: "Trade Kings", local: true },
  { name: "Zamtel", local: true },
  { name: "MTN" },
  { name: "Airtel" },
] as const;

function BrandMark({ brand }: { brand: Brand }) {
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
      onError={() => setFailed(true)}
      className="h-5 w-5 shrink-0 object-contain"
    />
  );
}

/** One horizontal "Popular Brands" strip of uniformly framed pills (no looping duplicates). */
export default function BrandStrip({ brands = POPULAR_BRANDS }: { brands?: readonly Brand[] }) {
  const { t } = useLanguage();
  return (
    <section aria-labelledby="home-brands" className="mt-3 border-y border-slate-200/80 bg-white py-3">
      <h2 id="home-brands" className="mb-2 px-3 text-base font-extrabold text-slate-800 sm:px-4">{t("home.brands.title")}</h2>
      <ScrollStrip label={t("home.brands.title")} fadeFrom="from-white" rowClassName="gap-2 px-3 sm:px-4">
        {brands.map((brand) => (
          <Link
            key={brand.name}
            to={`/shop?q=${encodeURIComponent(brand.name)}`}
            className="inline-flex h-11 min-w-[112px] shrink-0 snap-start items-center justify-center gap-2 rounded-full border border-slate-200 bg-white px-4 text-[13px] font-bold text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition hover:border-peza-orange/50 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-peza-orange"
          >
            <BrandMark brand={brand} />
            <span className="whitespace-nowrap">{brand.name}</span>
            {brand.local && <span aria-label="Zambian brand" className="text-[11px]">🇿🇲</span>}
          </Link>
        ))}
      </ScrollStrip>
    </section>
  );
}
