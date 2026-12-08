import { Smartphone, Sun, Sprout, Wrench, Beef, Car, Shirt, Briefcase, Factory, type LucideIcon } from "lucide-react";
import type { TranslationKey } from "@/lib/i18n";

/**
 * Typed config for every layered promo banner on the storefront.
 *
 * Copy lives in i18n keys and is rendered as live HTML over the visual, so banners never carry baked-in text
 * (which blurs, can't be translated and breaks at mobile ratios).
 *
 * `image` is optional. Department images live in `public/banners/<id>.webp` (transparent product cut-outs); if a file is
 * missing the card shows its gradient + icon fallback, so a missing asset never renders a broken image box.
 */
export interface PromoBanner {
  id: string;
  to: string;
  titleKey: TranslationKey;
  subtitleKey: TranslationKey;
  ctaKey: TranslationKey;
  badgeKey?: TranslationKey;
  icon: LucideIcon;
  /** Tailwind gradient stops for the base layer, e.g. "from-sky-900 to-indigo-700". */
  gradient: string;
  image?: string;
  /** `cover` for photos, `contain` for cut-out product shots on a gradient. */
  fit?: "cover" | "contain";
  /** Tailwind object-position class that keeps the subject visible when cropped. */
  focal?: string;
}

/** Wide hero carousel slides: gradient base, photo faded in on the right, live text on the left. */
export interface HeroSlide {
  id: string;
  to: string;
  eyebrowKey: TranslationKey;
  titleKey: TranslationKey;
  subtitleKey: TranslationKey;
  ctaKey: TranslationKey;
  /** Tailwind gradient stops, e.g. "from-blue-700 via-blue-600 to-indigo-500". */
  gradient: string;
  image?: string;
  focal?: string;
  /** `cover` (default) for photos blended in on the right; `contain` for transparent product cut-outs. */
  fit?: "cover" | "contain";
}

const unsplash = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=900&q=75`;

export const HERO_SLIDES: readonly HeroSlide[] = [
  { id: "tech", to: "/electronics", eyebrowKey: "hero.tech.eyebrow", titleKey: "hero.tech.title", subtitleKey: "hero.tech.subtitle", ctaKey: "hero.tech.cta", gradient: "from-[#1e40af] via-[#2563eb] to-[#4f46e5]", image: unsplash("photo-1468495244123-6c6c332eeece"), focal: "object-center" },
  { id: "fashion", to: "/fashion", eyebrowKey: "hero.fashion.eyebrow", titleKey: "hero.fashion.title", subtitleKey: "hero.fashion.subtitle", ctaKey: "hero.fashion.cta", gradient: "from-[#701a75] via-[#a21caf] to-[#e11d48]", image: unsplash("photo-1445205170230-053b83016050"), focal: "object-[65%_center]" },
  { id: "home", to: "/home", eyebrowKey: "hero.home.eyebrow", titleKey: "hero.home.title", subtitleKey: "hero.home.subtitle", ctaKey: "hero.home.cta", gradient: "from-[#064e3b] via-[#047857] to-[#0d9488]", image: unsplash("photo-1556911220-bff31c812dba"), focal: "object-center" },
  { id: "solar", to: "/shop?q=solar", eyebrowKey: "hero.solar.eyebrow", titleKey: "hero.solar.title", subtitleKey: "hero.solar.subtitle", ctaKey: "hero.solar.cta", gradient: "from-[#9a3412] via-[#ea580c] to-[#f59e0b]", image: "/banners/solar-hero.webp", fit: "contain" },
  { id: "farm", to: "/agro", eyebrowKey: "hero.farm.eyebrow", titleKey: "hero.farm.title", subtitleKey: "hero.farm.subtitle", ctaKey: "hero.farm.cta", gradient: "from-[#14532d] via-[#15803d] to-[#65a30d]", image: unsplash("photo-1542838132-92c53300491e"), focal: "object-center" },
] as const;

/** Slim full-width promo strips between sections. */
export interface PromoStripConfig {
  id: string;
  to: string;
  titleKey: TranslationKey;
  subtitleKey: TranslationKey;
  gradient: string;
  image?: string;
}

export const PROMO_STRIPS: readonly PromoStripConfig[] = [
  { id: "beauty", to: "/beauty", titleKey: "promo.beauty.title", subtitleKey: "promo.beauty.subtitle", gradient: "from-[#e8796b] via-[#f09a85] to-[#f7c6b0]", image: unsplash("photo-1596462502278-27bfdc403348") },
  { id: "groceries", to: "/groceries", titleKey: "promo.groceries.title", subtitleKey: "promo.groceries.subtitle", gradient: "from-[#166534] via-[#16a34a] to-[#86efac]", image: unsplash("photo-1542838132-92c53300491e") },
] as const;

/** Square 1:1 department cards. The seven core departments, then the platform tie-ins. */
export const DEPARTMENT_BANNERS: readonly PromoBanner[] = [
  { id: "electronics", to: "/electronics", titleKey: "dept.electronics.title", subtitleKey: "dept.electronics.subtitle", ctaKey: "home.cta.shop_now", badgeKey: "home.badge.layby", icon: Smartphone, gradient: "from-slate-900 to-sky-700", image: "/banners/electronics.webp", fit: "contain", focal: "object-bottom" },
  { id: "solar", to: "/shop?q=solar", titleKey: "dept.solar.title", subtitleKey: "dept.solar.subtitle", ctaKey: "home.cta.shop_now", badgeKey: "home.badge.layby", icon: Sun, gradient: "from-amber-700 to-orange-500", image: "/banners/solar.webp", fit: "contain", focal: "object-bottom" },
  { id: "farming", to: "/agro", titleKey: "dept.farming.title", subtitleKey: "dept.farming.subtitle", ctaKey: "home.cta.shop_now", icon: Sprout, gradient: "from-green-900 to-lime-600", image: "/banners/farming.webp", fit: "contain", focal: "object-bottom" },
  { id: "auto-spares", to: "/auto", titleKey: "dept.auto_spares.title", subtitleKey: "dept.auto_spares.subtitle", ctaKey: "home.cta.shop_now", icon: Wrench, gradient: "from-zinc-900 to-red-700", image: "/banners/auto-spares.webp", fit: "contain", focal: "object-bottom" },
  { id: "livestock", to: "/shop?cat=agriculture", titleKey: "dept.livestock.title", subtitleKey: "dept.livestock.subtitle", ctaKey: "home.cta.shop_now", icon: Beef, gradient: "from-[#3E2723] to-amber-700", image: "/banners/livestock.webp", fit: "contain", focal: "object-bottom" },
  { id: "vehicles", to: "/shop?cat=cars", titleKey: "dept.vehicles.title", subtitleKey: "dept.vehicles.subtitle", ctaKey: "home.cta.shop_now", icon: Car, gradient: "from-indigo-950 to-blue-600", image: "/banners/vehicles.webp", fit: "contain", focal: "object-bottom" },
  { id: "clothing", to: "/fashion", titleKey: "dept.clothing.title", subtitleKey: "dept.clothing.subtitle", ctaKey: "home.cta.shop_now", badgeKey: "home.badge.local", icon: Shirt, gradient: "from-rose-900 to-pink-600", image: "/banners/clothing.webp", fit: "contain", focal: "object-bottom" },
  { id: "opportunities", to: "/opportunities", titleKey: "dept.opportunities.title", subtitleKey: "dept.opportunities.subtitle", ctaKey: "home.cta.explore", badgeKey: "home.badge.free", icon: Briefcase, gradient: "from-emerald-900 to-[#2E7D32]" },
  { id: "suppliers", to: "/suppliers", titleKey: "dept.suppliers.title", subtitleKey: "dept.suppliers.subtitle", ctaKey: "home.cta.explore", icon: Factory, gradient: "from-[#1a0f0a] to-[#5D4037]" },
] as const;
