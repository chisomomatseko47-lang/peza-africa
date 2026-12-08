import { useState } from "react";
import { Link } from "react-router";
import { LayoutGrid, ArrowRight } from "lucide-react";
import ScrollStrip from "@/components/ScrollStrip";
import { useLanguage } from "@/lib/i18n";
import { categoryPath } from "../../../shared/seoCategories";

export interface StripCategory {
  id: number;
  name: string;
  slug: string;
  parentId?: number | null;
}

const FLUENT_3D = "https://cdn.jsdelivr.net/gh/shuding/fluentui-emoji-unicode/assets";

/** Fluent 3D emoji code per category slug (falls back to a name match, then a generic grid icon). */
const ICON_BY_SLUG: Record<string, string> = {
  electronics: "1f4bb", "phones-tablets": "1f4f1", laptops: "1f4bb", gaming: "1f3ae",
  fashion: "1f455", beauty: "1f484", home: "1f6cb", groceries: "1f9fa", "baby-kids": "1f9f8",
  auto: "1f527", cars: "1f697", bikes: "1f6b2", agro: "1f331", agriculture: "1f69c",
  books: "1f4da", services: "1f6e0", "sports-fitness": "26bd",
};

/** Pastel ring + fill per category, like a native app's icon shelf. */
const TINT_BY_SLUG: Record<string, string> = {
  agro: "bg-green-100 ring-green-300/70", agriculture: "bg-green-100 ring-green-300/70",
  auto: "bg-red-100 ring-red-300/70", cars: "bg-red-100 ring-red-300/70", bikes: "bg-red-100 ring-red-300/70",
  "baby-kids": "bg-amber-100 ring-amber-300/70", beauty: "bg-pink-100 ring-pink-300/70",
  electronics: "bg-sky-100 ring-sky-300/70", fashion: "bg-orange-100 ring-orange-300/70",
  groceries: "bg-lime-100 ring-lime-300/70", home: "bg-violet-100 ring-violet-300/70",
  books: "bg-indigo-100 ring-indigo-300/70", services: "bg-slate-100 ring-slate-300/70",
  "sports-fitness": "bg-teal-100 ring-teal-300/70",
};
const DEFAULT_TINT = "bg-slate-100 ring-slate-300/70";

function iconCode(cat: StripCategory): string | null {
  if (ICON_BY_SLUG[cat.slug]) return ICON_BY_SLUG[cat.slug];
  const n = cat.name.toLowerCase();
  if (n.includes("phone")) return "1f4f1";
  if (n.includes("solar")) return "2600";
  return null;
}

function CategoryIcon({ cat }: { cat: StripCategory }) {
  const [failed, setFailed] = useState(false);
  const code = iconCode(cat);
  if (!code || failed) return <LayoutGrid className="h-7 w-7 text-peza-orange" strokeWidth={1.8} aria-hidden />;
  return (
    <img
      src={`${FLUENT_3D}/${code}_3d.png`}
      alt=""
      aria-hidden
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-10 w-10 object-contain drop-shadow-[0_4px_4px_rgba(15,23,42,0.16)] sm:h-14 sm:w-14"
    />
  );
}

/** One horizontal "Shop by Category" strip: equal-width tiles, labels wrap to two lines at word breaks only. */
export default function CategoryStrip({ categories }: { categories: readonly StripCategory[] }) {
  const { t } = useLanguage();
  // Top-level categories only, de-duplicated by slug (the offline fallback lists electronics twice).
  const seen = new Set<string>();
  const list = categories.filter((c) => !c.parentId && !seen.has(c.slug) && seen.add(c.slug)).slice(0, 12);
  if (!list.length) return null;

  return (
    <section aria-labelledby="home-categories" className="pt-3">
      <div className="mb-2 flex items-center justify-between px-3 sm:px-4">
        <h2 id="home-categories" className="text-[13px] font-extrabold uppercase tracking-wide text-slate-800">{t("home.categories.title")}</h2>
        <Link to="/shop" className="inline-flex min-h-[36px] items-center gap-1 text-[13px] font-semibold text-slate-500 hover:text-peza-orange">{t("home.see_all")} <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>
      </div>
      <ScrollStrip label={t("home.categories.title")} rowClassName="gap-1.5 px-3 pb-1 sm:gap-3 sm:px-4">
        {list.map((cat) => (
          <Link
            key={cat.slug}
            to={categoryPath(cat.slug)}
            className="flex w-[70px] shrink-0 snap-start flex-col items-center gap-1.5 rounded-xl py-1 transition-transform active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-peza-orange sm:w-[88px]"
          >
            <span className={`grid h-[58px] w-[58px] place-items-center rounded-full ring-2 ring-inset shadow-[0_4px_12px_rgba(15,23,42,0.08)] sm:h-[72px] sm:w-[72px] ${TINT_BY_SLUG[cat.slug] ?? DEFAULT_TINT}`}>
              <CategoryIcon cat={cat} />
            </span>
            <span className="line-clamp-2 w-full text-center text-[11.5px] font-medium leading-[1.15] text-slate-800 [hyphens:none] [overflow-wrap:normal] sm:text-[13px]">
              {cat.name}
            </span>
          </Link>
        ))}
      </ScrollStrip>
    </section>
  );
}
