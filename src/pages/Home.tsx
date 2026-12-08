import { Link, useNavigate } from "react-router";
import { ChevronRight, Flame, Target, Zap, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { trpc } from "@/providers/trpc";
import PremiumProductCard from "@/components/PremiumProductCard";
import PromoBannerCard from "@/components/PromoBannerCard";
import ScrollStrip from "@/components/ScrollStrip";
import CategoryStrip from "@/components/home/CategoryStrip";
import BrandStrip from "@/components/home/BrandStrip";
import HomeStories from "@/components/stories/HomeStories";
import { getShopDestination } from "@/lib/shopNavigation";
import { useLanguage } from "@/lib/i18n";
import { LEAD_BANNERS, DEPARTMENT_BANNERS } from "@/data/departments";
import { FALLBACK_CATEGORIES } from "@/data/fallbackCatalog";

const CATEGORY_ROWS = [
  { slug: "electronics", title: "Trending in Electronics" },
  { slug: "fashion", title: "Trending in Fashion" },
  { slug: "beauty", title: "Beauty & Personal Care" },
  { slug: "home", title: "Home & Living" },
  { slug: "groceries", title: "Groceries & Essentials" },
  { slug: "baby-kids", title: "Baby & Toddler" },
  { slug: "agro", title: "Agriculture & Farm Supplies" },
  { slug: "auto", title: "Auto & Accessories" },
] as const;

/** Card width shared by every product rail so adjacent cards line up. */
const RAIL_CARD = "w-[164px] sm:w-[200px] lg:w-[220px] shrink-0 snap-start";

function ProductRail({ title, products, to, icon }: { title: string; products: readonly any[]; to: string; icon?: "flame" | "target" }) {
  if (!products.length) return null;
  return (
    <section className="mt-5">
      <div className="flex items-center justify-between mb-2.5 px-3 sm:px-4">
        <div className="flex items-center gap-2 min-w-0">
          {icon === "flame" && <Flame className="w-5 h-5 text-red-500 fill-red-500 shrink-0" />}
          {icon === "target" && <Target className="w-5 h-5 text-red-500 shrink-0" />}
          <h2 className="text-lg font-extrabold text-slate-800 truncate">{title}</h2>
        </div>
        <Link to={to} className="text-peza-orange text-sm font-bold flex items-center gap-0.5 whitespace-nowrap ml-3 shrink-0">
          View all <ChevronRight className="w-4 h-4" />
        </Link>
      </div>
      <ScrollStrip label={title} rowClassName="items-stretch gap-2.5 px-3 pb-1 sm:gap-3 sm:px-4">
        {products.slice(0, 10).map((p) => (
          <div key={p.id} className={`${RAIL_CARD} flex`}>
            <PremiumProductCard product={p} />
          </div>
        ))}
      </ScrollStrip>
    </section>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const goToShop = () => {
    const destination = getShopDestination();
    if (destination.startsWith("http")) window.location.assign(destination);
    else navigate(destination);
  };

  const { data: categories } = trpc.category.list.useQuery();
  const { data: featured } = trpc.product.featured.useQuery();
  const { data: deals } = trpc.product.deals.useQuery();
  const { data: electronics } = trpc.product.list.useQuery({ category: "electronics", sort: "newest", limit: 12 });
  const { data: fashion } = trpc.product.list.useQuery({ category: "fashion", sort: "newest", limit: 12 });
  const { data: beauty } = trpc.product.list.useQuery({ category: "beauty", sort: "newest", limit: 12 });
  const { data: home } = trpc.product.list.useQuery({ category: "home", sort: "newest", limit: 12 });
  const { data: groceries } = trpc.product.list.useQuery({ category: "groceries", sort: "newest", limit: 12 });
  const { data: babyKids } = trpc.product.list.useQuery({ category: "baby-kids", sort: "newest", limit: 12 });
  const { data: agro } = trpc.product.list.useQuery({ category: "agro", sort: "newest", limit: 12 });
  const { data: auto } = trpc.product.list.useQuery({ category: "auto", sort: "newest", limit: 12 });
  const { data: marketData } = trpc.market.list.useQuery();

  const categoryList = categories?.length ? categories : FALLBACK_CATEGORIES;
  // Only real listings: an empty section is hidden rather than filled with placeholder products.
  const productFor = (data: any[] | undefined) => data ?? [];
  const dealProducts = productFor(deals);
  const featuredProducts = productFor(featured);
  const electronicsProducts = productFor(electronics);
  const fashionProducts = productFor(fashion);
  const beautyProducts = productFor(beauty);
  const homeProducts = productFor(home);
  const groceryProducts = productFor(groceries);
  const babyProducts = productFor(babyKids);
  const agroProducts = productFor(agro);
  const autoProducts = productFor(auto);

  return (
    <div className="mx-auto max-w-7xl overflow-x-clip bg-slate-50/60 pb-6">
      <h1 className="sr-only">Online shopping in Zambia: phones, fashion, groceries and more from local sellers, with prices in Kwacha and cash on delivery</h1>

      <CategoryStrip categories={categoryList} />
      <BrandStrip />

      {/* Lead rail: tall 4:5 live-code banners, swipeable on phones, three across on desktop. */}
      <section aria-labelledby="home-featured" className="mt-4">
        <h2 id="home-featured" className="mb-2 px-3 text-base font-extrabold text-slate-800 sm:px-4">{t("home.featured.title")}</h2>
        <ScrollStrip label={t("home.featured.title")} rowClassName="gap-3 px-3 pb-1 sm:px-4">
          {LEAD_BANNERS.map((banner, i) => (
            <PromoBannerCard key={banner.id} banner={banner} variant="lead" priority={i === 0} className="w-[78%] shrink-0 snap-start sm:w-[44%] lg:w-[31%]" />
          ))}
        </ScrollStrip>
      </section>

      {dealProducts.length > 0 && <section className="mt-5">
        <div className="mb-2.5 flex items-center gap-2 px-3 sm:px-4">
          <Zap className="h-5 w-5 shrink-0 fill-peza-orange text-peza-orange" />
          <h2 className="text-lg font-extrabold text-slate-800">Flash Deals</h2>
          <button onClick={goToShop} className="ml-auto flex min-h-[44px] items-center gap-0.5 text-sm font-bold text-peza-orange">View all <ChevronRight className="h-4 w-4" /></button>
        </div>
        <ScrollStrip label="Flash Deals" rowClassName="items-stretch gap-2.5 px-3 pb-1 sm:gap-3 sm:px-4">
          {dealProducts.slice(0, 10).map((p) => <div key={p.id} className={`${RAIL_CARD} flex`}><PremiumProductCard product={p} /></div>)}
        </ScrollStrip>
      </section>}

      {/* Departments: square live-code cards in a grid. */}
      <section aria-labelledby="home-departments" className="mt-6 px-3 sm:px-4">
        <h2 id="home-departments" className="mb-2.5 text-lg font-extrabold text-slate-800">{t("home.departments.title")}</h2>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
          {DEPARTMENT_BANNERS.map((banner) => <PromoBannerCard key={banner.id} banner={banner} variant="department" />)}
        </div>
      </section>

      <ProductRail title="Trending Now" products={featuredProducts} to="/shop" icon="flame" />
      <ProductRail title="Recommended for You" products={electronicsProducts.length ? electronicsProducts : featuredProducts} to="/shop" icon="target" />
      <ProductRail title={CATEGORY_ROWS[0].title} products={electronicsProducts} to="/electronics" />
      <ProductRail title={CATEGORY_ROWS[1].title} products={fashionProducts} to="/fashion" />
      <ProductRail title={CATEGORY_ROWS[2].title} products={beautyProducts} to="/beauty" />
      <ProductRail title={CATEGORY_ROWS[3].title} products={homeProducts} to="/home" />
      <ProductRail title={CATEGORY_ROWS[4].title} products={groceryProducts} to="/groceries" />
      <ProductRail title={CATEGORY_ROWS[5].title} products={babyProducts} to="/baby-kids" />
      <ProductRail title={CATEGORY_ROWS[6].title} products={agroProducts} to="/agro" />
      <ProductRail title={CATEGORY_ROWS[7].title} products={autoProducts} to="/auto" />

      <HomeStories />

      {marketData && marketData.length > 0 && (
        <section className="mt-6 px-3 sm:px-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-slate-800">Market Prices</h2>
            <Link to="/market-prices" className="flex min-h-[44px] items-center gap-1 text-sm font-bold text-peza-orange">All prices <ChevronRight className="h-4 w-4" /></Link>
          </div>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {marketData.slice(0, 5).map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1 text-[13px] font-medium leading-snug text-slate-700">{m.item}</span>
                <span className="shrink-0 text-right text-[13px] font-bold tabular-nums text-slate-900">{m.price}</span>
                <span className={`flex w-16 shrink-0 items-center justify-end gap-0.5 text-xs font-bold tabular-nums ${m.isUp === true ? "text-peza-green" : m.isUp === false ? "text-peza-red" : "text-slate-500"}`}>
                  {m.isUp === true ? <TrendingUp className="h-3 w-3" aria-hidden /> : m.isUp === false ? <TrendingDown className="h-3 w-3" aria-hidden /> : <Minus className="h-3 w-3" aria-hidden />}{m.change}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
