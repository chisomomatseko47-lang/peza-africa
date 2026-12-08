import { useState } from "react";
import { Link } from "react-router";
import { LayoutGrid } from "lucide-react";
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
      className="h-11 w-11 object-contain drop-shadow-[0_4px_4px_rgba(15,23,42,0.16)]"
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
      <h2 id="home-categories" className="mb-2 px-3 text-base font-extrabold text-slate-800 sm:px-4">{t("home.categories.title")}</h2>
      <ScrollStrip label={t("home.categories.title")} rowClassName="gap-2 px-3 pb-1 sm:gap-3 sm:px-4">
        {list.map((cat) => (
          <Link
            key={cat.slug}
            to={categoryPath(cat.slug)}
            className="flex w-[76px] shrink-0 snap-start flex-col items-center gap-1.5 rounded-xl py-1 transition-transform active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-peza-orange sm:w-[88px]"
          >
            <span className="grid h-[60px] w-[60px] place-items-center rounded-full border border-slate-200/90 bg-[radial-gradient(circle_at_32%_24%,#fff_0_22%,#f8fbff_47%,#eaf3ff_100%)] shadow-[0_6px_15px_rgba(37,99,235,0.10)] sm:h-[68px] sm:w-[68px]">
              <CategoryIcon cat={cat} />
            </span>
            <span className="line-clamp-2 min-h-[2.4em] w-full text-center text-[11px] font-semibold leading-[1.2] text-slate-700 [hyphens:none] [overflow-wrap:normal] sm:text-xs">
              {cat.name}
            </span>
          </Link>
        ))}
      </ScrollStrip>
    </section>
  );
}
