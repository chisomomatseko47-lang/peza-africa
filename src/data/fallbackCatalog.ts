// Category chips only, shown if the categories query fails. There are deliberately no placeholder
// products: the shop shows real listings or nothing.
export const FALLBACK_CATEGORIES = [
  { id: -1, name: "Phones & Accessories", slug: "electronics", image: null },
  { id: -2, name: "Electronics", slug: "electronics", image: null },
  { id: -3, name: "Fashion", slug: "fashion", image: null },
  { id: -4, name: "Beauty & Personal Care", slug: "beauty", image: null },
  { id: -5, name: "Home & Living", slug: "home", image: null },
  { id: -6, name: "Groceries", slug: "groceries", image: null },
  { id: -7, name: "Baby & Toddler", slug: "baby-kids", image: null },
  { id: -8, name: "Automotive", slug: "auto", image: null },
  { id: -9, name: "Agriculture", slug: "agro", image: null },
] as const;
