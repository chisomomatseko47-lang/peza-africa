import {
  Smartphone, Sun, Sprout, Wrench, Beef, Car, Shirt, LineChart, Briefcase, Factory, Laptop, Home as HomeIcon,
  ShoppingBasket, type LucideIcon,
} from "lucide-react";
import type { TranslationKey } from "@/lib/i18n";

/**
 * Typed config for every layered promo banner on the storefront.
 *
 * Copy lives in i18n keys and is rendered as live HTML over the visual, so banners never carry baked-in text
 * (which blurs, can't be translated and breaks at mobile ratios).
 *
 * `image` is optional. Department paths point at `public/banners/<id>.webp`; until that file exists the card shows
 * its gradient + icon fallback, so a missing asset never renders a broken image box.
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

/** Large 4:5 cards in the swipeable lead rail (storefront + market tie-ins). */
export const LEAD_BANNERS: readonly PromoBanner[] = [
  {
    id: "lead-electronics", to: "/electronics", titleKey: "dept.electronics.title", subtitleKey: "dept.electronics.subtitle",
    ctaKey: "home.cta.shop_now", badgeKey: "home.badge.layby", icon: Laptop, gradient: "from-slate-950 via-slate-800 to-orange-700",
    image: "https://images.unsplash.com/photo-1468495244123-6c6c332eeece?auto=format&fit=crop&w=1080&q=80", fit: "cover", focal: "object-center",
  },
  {
    id: "lead-fashion", to: "/fashion", titleKey: "dept.clothing.title", subtitleKey: "dept.clothing.subtitle",
    ctaKey: "home.cta.shop_now", badgeKey: "home.badge.local", icon: Shirt, gradient: "from-fuchsia-950 via-purple-900 to-rose-700",
    image: "https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=1080&q=80", fit: "cover", focal: "object-[60%_center]",
  },
  {
    id: "lead-groceries", to: "/groceries", titleKey: "dept.groceries.title", subtitleKey: "dept.groceries.subtitle",
    ctaKey: "home.cta.shop_now", icon: ShoppingBasket, gradient: "from-green-950 via-green-800 to-lime-600",
    image: "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1080&q=80", fit: "cover", focal: "object-center",
  },
  {
    id: "lead-home", to: "/home", titleKey: "dept.home.title", subtitleKey: "dept.home.subtitle",
    ctaKey: "home.cta.shop_now", badgeKey: "home.badge.layby", icon: HomeIcon, gradient: "from-emerald-950 via-emerald-800 to-amber-600",
    image: "https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=1080&q=80", fit: "cover", focal: "object-center",
  },
  {
    id: "lead-market", to: "/market-prices", titleKey: "dept.market.title", subtitleKey: "dept.market.subtitle",
    ctaKey: "home.cta.explore", badgeKey: "home.badge.daily", icon: LineChart, gradient: "from-[#3E2723] via-[#5D4037] to-amber-600",
  },
] as const;

/** Square 1:1 department cards. The seven core departments, then the platform tie-ins. */
export const DEPARTMENT_BANNERS: readonly PromoBanner[] = [
  { id: "electronics", to: "/electronics", titleKey: "dept.electronics.title", subtitleKey: "dept.electronics.subtitle", ctaKey: "home.cta.shop_now", badgeKey: "home.badge.layby", icon: Smartphone, gradient: "from-slate-900 to-sky-700", image: "/banners/electronics.webp", fit: "contain", focal: "object-bottom" },
  { id: "solar", to: "/shop?q=solar", titleKey: "dept.solar.title", subtitleKey: "dept.solar.subtitle", ctaKey: "home.cta.shop_now", badgeKey: "home.badge.layby", icon: Sun, gradient: "from-amber-700 to-orange-500", image: "/banners/solar.webp", fit: "contain", focal: "object-bottom" },
  { id: "farming", to: "/agro", titleKey: "dept.farming.title", subtitleKey: "dept.farming.subtitle", ctaKey: "home.cta.shop_now", icon: Sprout, gradient: "from-green-900 to-lime-600", image: "/banners/farming.webp", fit: "cover", focal: "object-center" },
  { id: "auto-spares", to: "/auto", titleKey: "dept.auto_spares.title", subtitleKey: "dept.auto_spares.subtitle", ctaKey: "home.cta.shop_now", icon: Wrench, gradient: "from-zinc-900 to-red-700", image: "/banners/auto-spares.webp", fit: "contain", focal: "object-bottom" },
  { id: "livestock", to: "/shop?cat=agriculture", titleKey: "dept.livestock.title", subtitleKey: "dept.livestock.subtitle", ctaKey: "home.cta.shop_now", icon: Beef, gradient: "from-[#3E2723] to-amber-700", image: "/banners/livestock.webp", fit: "cover", focal: "object-center" },
  { id: "vehicles", to: "/shop?cat=cars", titleKey: "dept.vehicles.title", subtitleKey: "dept.vehicles.subtitle", ctaKey: "home.cta.shop_now", icon: Car, gradient: "from-indigo-950 to-blue-600", image: "/banners/vehicles.webp", fit: "contain", focal: "object-bottom" },
  { id: "clothing", to: "/fashion", titleKey: "dept.clothing.title", subtitleKey: "dept.clothing.subtitle", ctaKey: "home.cta.shop_now", badgeKey: "home.badge.local", icon: Shirt, gradient: "from-rose-900 to-pink-600", image: "/banners/clothing.webp", fit: "cover", focal: "object-top" },
  { id: "opportunities", to: "/opportunities", titleKey: "dept.opportunities.title", subtitleKey: "dept.opportunities.subtitle", ctaKey: "home.cta.explore", badgeKey: "home.badge.free", icon: Briefcase, gradient: "from-emerald-900 to-[#2E7D32]" },
  { id: "suppliers", to: "/suppliers", titleKey: "dept.suppliers.title", subtitleKey: "dept.suppliers.subtitle", ctaKey: "home.cta.explore", icon: Factory, gradient: "from-[#1a0f0a] to-[#5D4037]" },
] as const;
