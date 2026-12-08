// Categories that have their own indexable page at /{slug}. Others open as /shop?cat={slug}.
export const SEO_CATEGORIES: Record<string, string> = {
  electronics: "Electronics", home: "Home & Living", fashion: "Fashion", groceries: "Groceries",
  auto: "Auto Parts", beauty: "Beauty", "baby-kids": "Baby & Kids", agro: "Agro & Farming",
};

/** A crawlable link to a category. */
export const categoryPath = (slug: string): string => (SEO_CATEGORIES[slug] ? `/${slug}` : `/shop?cat=${encodeURIComponent(slug)}`);
