# PEZA Africa: Omnichannel SEO Project, Phase 1 Audit and Plan

**Status:** plan only. No code, config, database or production changes were made for this report.
**Prepared:** 7 December 2026 (audit run between 08:55 and 09:30 UTC, 10:55 to 11:30 Africa/Lusaka).
**Scope:** `https://shop.peza.africa` (Vercel project `peza-africa`, repo `Kivara-technologies/peza-africa`, branch `origin/main` at `2d32283`), plus the brand site `https://www.peza.africa`, because it competes for the same brand searches.

**Evidence labels used throughout**

- **Verified**: checked directly during this audit (HTTP fetch, code at `origin/main`, read-only SQL on Supabase project `gdepfxbqjcwerahdqrnx`, Vercel API, or the in-app browser).
- **Inferred**: a reasonable conclusion from verified evidence, but not tested end to end.
- **Not yet verified**: needs data or access we don't have yet (Search Console, GA4, field Core Web Vitals and so on).

> Note: the local checkout is on `feat/peza-opportunities` (PR #7). Every code finding below was read from `origin/main`, which is what production runs. PR #7 adds Gemini (`server/lib/ai.ts`) and an `/api/cron/opportunities` job. Neither is on `main` yet.

---

## 0. Executive summary: the 10 things that matter most

| # | Finding | Severity | Evidence |
|---|---|---|---|
| 1 | **Product ratings and review counts are shown, but no reviews exist.** All 325 active products have `review_count > 0`: 17 to 145 on the 30 indexable products, for example "4.6 (19 reviews)" on product 36. There is no reviews table. `products.rating` defaults to `4.5`, and the CSV importer copies ratings from other retailers (its template uses Takealot). Product pages also hard-code "⭐ 4.8 Verified Seller". | **Critical** (trust, Google policy, consumer law) | Verified (SQL, `ProductDetail.tsx:113-127`, `db/schema.ts`, `AdminProductImporter.tsx:8`) |
| 2 | **Fake urgency.** The "Flash Deals" countdown is hard-coded to start at 01:23:45 on every visit. | High | Verified (`Home.tsx:99`) |
| 3 | **Unproven trust badges.** "Easy Returns", "Fast Delivery" and "Secure Payment" appear on every product, but no return policy is published (`RETURN_DAYS = null` in `seo.ts`). | High | Verified |
| 4 | **Crawlers get an empty body.** Each URL gets a correct server-rendered `<head>` (title, description, canonical, OG, JSON-LD), but `<body>` is only `<div id="root"></div>`. Google has to execute about 958 KB of JavaScript (286 KB compressed) to see any content or links. Most AI crawlers (GPTBot, PerplexityBot, ClaudeBot) and social scrapers do not run JavaScript. | High | Verified (Googlebot-UA fetch, bundle sizes) |
| 5 | **Almost no crawlable internal links.** The rendered homepage has **1** `<a href>` (WhatsApp) against 257 `<button>`s. Category, product, "View all" and nav items all use `onClick={navigate(...)}`. Google discovers URLs through `<a href>`, so today it finds products only through the sitemap. | High | Verified (in-browser DOM count, `Home.tsx:160-225`) |
| 6 | **The catalogue is mostly demo, stock-photo and thin.** 295 of 325 active products are `demo-*` (noindexed, but shown to shoppers with fabricated ratings). All 325 use Unsplash images (0 have `real_photo`), and 324 have descriptions under 80 characters. Only 30 products are indexable. Merchant Center and Meta catalogue approval need real product images. | High | Verified (SQL) |
| 7 | **There is no analytics or attribution at all.** No GA4, Meta Pixel, TikTok Pixel, Vercel Analytics or UTM capture. `orders.channel` exists (all 4 orders are `web`), but source, keyword and campaign are never stored. | **Critical for the stated top priority** | Verified (repo grep, SQL) |
| 8 | **The brand site `www.peza.africa` hurts the brand entity.** It claims "Zambia's #1 Commerce Platform" (13 times) and "leading" (4 times), which are unsubstantiated authority claims. Its sitemap lists 10 URLs: 6 return 404, 1 timed out, and `/shop` uses a **307** (temporary) redirect to the shop. | High | Verified (fetch) |
| 9 | **Soft-404 risk on product pages.** `ProductDetail.tsx` renders "Product not found" while data is still loading (it has no loading state). The in-app browser caught this text on first paint of a live product. | Medium | Verified (code), Inferred (Google impact) |
| 10 | **The SEO foundations are good and should be kept.** Per-route `<head>` injection (`api/page.ts` + `server/lib/seo.ts`), dynamic sitemap, Product + Offer + shipping + BreadcrumbList JSON-LD, Article JSON-LD for stories, real 404 statuses, noindex on private and demo pages, canonical stripping of query strings, http→https 308, and SSO protection on `*.vercel.app` (no duplicate-host indexing). | Strength | Verified |

**Recommendation:** fix items 1 to 3 (honesty) and 7 (attribution) before any growth work. Ranking and advertising traffic sent to pages with fabricated reviews is a liability, and growth without attribution can't be measured against revenue.

---

## 1. SEO audit

### 1.1 Meta titles and descriptions

| Page | Title (live) | Description | Status |
|---|---|---|---|
| `/` | Online Shopping in Zambia \| Pay on Delivery \| Peza (51 chars) | Good, under 155 chars | Verified, good |
| `/electronics` and the other 7 categories | "{Cat} Prices in Zambia \| Shop Online \| Peza" | Template text, same on every category apart from the name | Verified. OK, but thin |
| `/product/:id` | "{Name} Price in Zambia: K850", fitted to 59 chars | "Buy … in Zambia for K850. In stock. Pay cash on delivery…" | Verified, strong pattern |
| `/stories`, `/about`, `/jobs`, … | "{Label} \| Peza" | "{Label}. Peza is Zambia's online marketplace…" (the label repeats the title) | Verified. Weak, needs bespoke copy |
| `/stories/:slug` | From the article | Excerpt | Verified (code); 0 published stories, so not seen live |
| Private pages (`/cart`, …) | "Peza Shop" + `noindex` | n/a | Verified, correct |

- **Brand inconsistency (Verified):** titles say "Peza", the UI and WhatsApp copy say "PEZA", the www site says "Peza Zambia". Pick one display form. "PEZA Africa" or "Peza" should be used the same way in titles, `Organization.name`, OG `site_name`, Business Profile and social handles.
- **Categories missing from SEO (Verified):** the DB has 15 active categories (`farm-inputs`, `cars`, `used-cars`, `motorcycles`, `bikes`, `agriculture`, `services` in addition to the 8 in `seo.ts`). The 7 extra slugs return 404 at `/{slug}` and appear only as `/shop?cat=…`, whose canonical is `/shop`. The homepage chips show labels ("Phones & Accessories", "Automotive") that don't match the SEO names.

### 1.2 Headings

- Homepage `<h1>` is the **rotating banner title** ("Tech Worth Bringing Home" / "Make Home Feel Better"). It changes every 5 seconds and contains no target keyword (Verified, `Home.tsx:192`). There are 11 `<h2>` section titles (Verified).
- Product page: `<h1>` = product name (Verified, good).
- Crawlers that don't run JavaScript see **no headings at all** (Verified, empty body).

### 1.3 Canonicals

- Self-referencing canonical on every indexable route. Query strings and trailing slashes are normalised (`/electronics/` → canonical `/electronics`, `/?utm_source=x` → `/`, `/shop?cat=fashion` → `/fashion`, `/index.html` → `/`). Verified.
- `/electronics/` and `/index.html` return 200 rather than redirecting (Verified). The canonical handles it; a 308 redirect would be cleaner (low priority).
- Cross-domain: `www.peza.africa` canonicals to itself and links to the shop. No conflict, but the two sites split brand signals (see §6.6).

### 1.4 robots.txt

```
User-agent: *
Allow: /
Sitemap: https://shop.peza.africa/sitemap.xml
```
Verified. It is valid and allows all crawlers, including AI crawlers (good for AI-search visibility). There is no `Disallow` for `/api/`. The tRPC GET URLs are not linked, so this is low risk, but adding `Disallow: /api/` is recommended. `/admin` is client-routed and gets `noindex` (Verified).

### 1.5 Sitemap

- `/sitemap.xml` is dynamic (`api/sitemap.ts`), returns 200 and 46 URLs: home, 8 categories, 7 public pages, 30 products (Verified).
- Gaps: no `<lastmod>` (Google uses it when it is accurate), no image sitemap, stories are included only when published (0 today), and the 7 extra categories are absent. It queries `stock > 0` but **not `is_active`** (Inferred: hidden products could leak into the sitemap). TTFB was 3.6 s, the slowest URL tested (Verified).
- The `www.peza.africa` sitemap has 6 dead URLs with `lastmod 2025-06-01` and lists `/dashboard` (Verified).

### 1.6 Structured data

| Type | Where | Status |
|---|---|---|
| `OnlineStore` (Organization) + `WebSite` + `SearchAction` | Homepage, static in `index.html` | Verified present. Missing `sameAs` (social profiles), `contactPoint` and `address`. On non-home pages `injectHead` strips this block, so the Organization appears on `/` only (fine). |
| `Product` + `Offer` (ZMW, availability, `OfferShippingDetails` K150 to ZM) | Product pages | Verified. Missing `description`, `brand`, `gtin`/`mpn` where real, `hasMerchantReturnPolicy` (deliberately off until a policy exists, correct), and `shippingDetails.deliveryTime`. `seller` is the vendor name as a bare Organization. |
| `BreadcrumbList` | Products, categories, stories | Verified |
| `Article` | Story pages | Verified (code); no live examples |
| `Review` / `AggregateRating` | Nowhere | Verified absent. **This is correct and must stay that way** until real, verified-purchase reviews exist (§0 item 1). The UI should stop showing the fabricated ratings too. |
| `ItemList` on categories, `FAQPage`, `LocalBusiness` | Absent | Opportunity. `LocalBusiness` only if PEZA has a real, verifiable address. |
| www site `Organization` | `www.peza.africa` | Verified. Its `description` claims "Zambia's leading…", which must be removed. |

### 1.7 Open Graph and Twitter cards

- Every route gets its own `og:title`, `og:description`, `og:url` and `og:image` (1200×630), plus `twitter:card=summary_large_image` (Verified). Product OG images are Unsplash crops (Verified), so shared WhatsApp and Facebook links show **stock photos, not the real item** (Inferred: a conversion and trust issue once real sellers list).
- Missing `twitter:title`/`twitter:image` (X falls back to OG, which is fine), `og:image:alt` and product-specific `product:price:amount`/`product:price:currency` OG tags (useful for Facebook and Pinterest).

### 1.8 Image alt text

- Homepage: 153 `<img>`, 9 without `alt`, 151 `loading="lazy"` (Verified). Product images use `alt={product.name}` (Verified).
- Images come from `images.unsplash.com`, `cdn.jsdelivr.net` and `cdn.simpleicons.org` (Verified). They are third-party hosted, there is no image sitemap and none are real product photos.

### 1.9 Internal links

- **Critical:** links are buttons. Only 1 `<a href>` on the rendered homepage; product pages have 2, both `wa.me` (Verified). Category chips, product cards, "View all", the bottom nav and the header all use `navigate()`.
- No cross-linking between related products, category to product links, or breadcrumb links visible in HTML (JSON-LD breadcrumbs exist, Verified).

### 1.10 Broken links and redirects

| Check | Result |
|---|---|
| `http://shop.peza.africa/` | 308 → https (Verified, good) |
| `https://peza.africa/` | 308 → `https://www.peza.africa/` (Verified) |
| `https://www.peza.africa/shop` | **307** → `https://shop.peza.africa/` (Verified). Should be 308 or 301. |
| www sitemap blog URLs | 6 × 404, 1 × timeout (Verified) |
| `/does-not-exist-xyz`, `/product/999999`, `/llms.txt` | real 404 + noindex (Verified, good) |
| `/chilimba` | client-side `<Navigate>` to `/about` (Verified). It is in `PRIVATE_PAGES`, so it serves 200 + noindex rather than a real 301 (Inferred: should be a server redirect). |
| A console 404 on homepage load | Observed in the browser, resource not identified (Not yet verified) |

### 1.11 Crawlability: what Googlebot actually gets

Fetched with the Googlebot user-agent (Verified):

- `<head>` per route: correct and complete. **This part is already solved and should be kept.**
- `<body>`: `<div id="root"></div>` plus one 958 KB JS module. No text, no links, no prices, no product description in HTML.
- Google: renders JS in a deferred second wave, so content is eventually seen (Inferred). Discovery depends on the sitemap because there are no `<a href>` links (Verified).
- Bing, AI crawlers (GPTBot / OAI-SearchBot, PerplexityBot, ClaudeBot, Google-Extended training is separate), WhatsApp/Facebook/LinkedIn scrapers: generally **don't execute JS** (Inferred from vendor docs). They see the title, description and JSON-LD only. The JSON-LD Product block is therefore the main machine-readable content today.
- Edge cache: `s-maxage=600, stale-while-revalidate=86400` on HTML (Verified). Good.

### 1.12 Core Web Vitals and page speed

| Measurement | Result | Label |
|---|---|---|
| PageSpeed Insights API (keyless) | **Failed: HTTP 429, daily quota exhausted.** Needs a `PAGESPEED_API_KEY` (free Google Cloud key). | Verified failure |
| CrUX field data (real-user CWV) | Not retrieved (same quota). The site probably has too little traffic for CrUX anyway. | Not yet verified |
| In-app browser, mobile emulation (375×812, Pixel UA), **warm cache, no CPU/network throttling**, Lusaka-area connection via Vercel `cpt1` (Cape Town) edge | Home: TTFB 899 ms, FCP 1,224 ms, LCP 1,488 ms (Unsplash hero image), CLS 0.004. Product 36: TTFB 350 ms, FCP 472 ms, LCP 2,572 ms. | Verified, but **optimistic**: not a lab-standard test |
| curl TTFB (Googlebot UA, cold) | 0.8 s to 1.8 s for HTML; sitemap 3.6 s | Verified |
| JS bundle | 1 module, 958 KB raw / 286 KB compressed, no route code-splitting except admin | Verified |
| CSS | 30 KB compressed | Verified |

Assessment (Inferred): on a mid-range Android phone on Zambian 3G/4G with a cold cache, a 286 KB compressed and roughly 1 MB parsed bundle that must run before *any* content paints is the main LCP and INP risk. Expect a much worse mobile LCP than the warm-cache 1.5 s figure. **Action:** get a PSI API key and record a baseline (mobile and desktop, 5 key URLs) before any optimisation.

### 1.13 Mobile

- Responsive layout, viewport meta, bottom nav and the USSD "*384#" banner work at 375 px (Verified, browser).
- Tap-target and contrast audits not run (needs Lighthouse; Not yet verified).
- Mobile-first indexing sees the same JS-only body (Verified).

---

## 2. Architecture assessment (inspected, not assumed)

The brief says Next.js. **It is not Next.js** (Verified):

| Layer | Actual |
|---|---|
| Front end | Vite 6 + React 19 SPA, react-router v7 (declarative `<Routes>` in `src/App.tsx`), Tailwind, Radix/shadcn UI |
| API | tRPC 11 on Hono, served by Vercel Node functions at `/api/[...path]` |
| SEO layer | `vercel.json` rewrites every non-API path to `/api/page?path=…`. That function fetches the built `index.html` once per instance, swaps `<head>` tags using `server/lib/seo.ts` (DB lookup for products and stories), and returns it with edge caching. `/sitemap.xml` → `/api/sitemap`. |
| Data | Supabase Postgres, drizzle-orm with raw-SQL migrations (`db/migrations/0000…0017`), RLS locked, server-only access |
| Jobs | Vercel Cron in `vercel.json` (`/api/cron/market-prices` daily 05:00 UTC; `/api/cron/opportunities` only on PR #7), guarded by `CRON_SECRET` with constant-time compare (`server/routes/cron.ts`), with a `?dry=1` convention |
| Messaging | WhatsApp via Meta Cloud API or Infobip (`server/lib/whatsapp.ts`), inbound webhook + bot (`server/routes/whatsapp.ts`, `server/bot/engine.ts`), outbox retry queue |
| Audit | `admin_audit_log` table |
| Admin | `/admin/*` lazy-loaded console: Overview, Orders, Products, Sellers, Riders, People, Stories, Messages, Activity |
| Tests | vitest + PGlite; `server/lib/seo.test.ts` exists |
| Hosting | Vercel team `vonse`, project `peza-africa`, domain `shop.peza.africa`, Node 24, SSO protection on non-custom domains. Brand site `www.peza.africa` is a **different deployment** (most likely Vercel project `peza-platform`; Inferred). |

**Implication:** a full move to Next.js or SSR is *not* needed to fix crawlability. The existing `api/page.ts` head-injection can be extended to inject a **lightweight server-rendered HTML body** (H1, price, description, breadcrumb links, related-product `<a href>` links) inside `#root`, which React then replaces on mount. Pre-rendering a static HTML fragment per route is a far smaller change than migrating frameworks. Recommended over a migration.

---

## 3. Existing vs missing SEO capabilities

| Capability | Exists? | Notes |
|---|---|---|
| Per-route title, description, canonical, OG | ✅ | `seo.ts` + `api/page.ts` (Verified) |
| Dynamic XML sitemap | ✅ partial | No lastmod, images, or extra categories |
| robots.txt | ✅ | |
| Product / Offer / Breadcrumb / Article JSON-LD | ✅ | |
| Organization / WebSite / SearchAction | ✅ homepage | Missing sameAs and contactPoint |
| Noindex for private, demo and 404 pages | ✅ | |
| Server-rendered body content | ❌ | |
| Crawlable `<a href>` internal links | ❌ | |
| Real product photos | ❌ | 0 / 325 |
| Real reviews system | ❌ | Fabricated counts shown instead |
| Return policy page | ❌ | Blocks `MerchantReturnPolicy` and Merchant Center |
| Content hub (Stories) | ✅ built, 0 published | |
| City / local landing pages | ❌ by design (`CITIES = {}` waits for real content, correct) | |
| `llms.txt` | ❌ (404) | |
| GA4 / GTM | ❌ | |
| Meta Pixel + Conversions API | ❌ | |
| TikTok Pixel + Events API | ❌ | |
| UTM / referrer / click-ID capture | ❌ | |
| Search Console verification | Not yet verified | Ask the owner. No verification meta tag in HTML; DNS verification possible. |
| Merchant Center feed | ❌ | |
| Meta / TikTok catalogue feed | ❌ | |
| Google Business Profile | Not yet verified | |
| SEO / attribution dashboard in admin | ❌ | Overview has GMV and orders only |
| Cron + audit-log infrastructure to reuse | ✅ | |
| Gemini client | Only on PR #7 branch | |

---

## 4. Keyword research strategy

**No search volumes or difficulty scores are given in this report**, because none have been measured. Every keyword list below is a *hypothesis set* to be validated.

### 4.1 Data sources (in order of trust)

| Source | Gives | Access needed | Cost |
|---|---|---|---|
| Google Search Console | Real queries, impressions, clicks, CTR, position for shop.peza.africa | Domain-property verification (DNS TXT on `peza.africa`) | Free |
| Google Keyword Planner | Volume ranges for Zambia (location = Zambia, language = English) | Google Ads account (no spend needed for ranges; exact volumes need active spend) | Free / ranges |
| Google Trends | Relative interest in Zambia, seasonality, rising queries | None | Free |
| Google autocomplete / People Also Ask / Related searches (location Zambia) | Long-tail phrasing | Manual or a SERP API | Free / paid API |
| Bing Webmaster Tools | Bing queries + keyword research | Verification | Free |
| Meta Ad Library, TikTok Creative Center | Social trends and competitor ads in Zambia | None | Free |
| Own data: on-site search queries (`/shop?q=`), WhatsApp bot messages (`wa_messages`) | What Zambian buyers actually type | Already in our DB; needs logging of `q` | Free |
| Paid tools (Semrush / Ahrefs / DataForSEO) | Estimated volumes and competitor keywords | Subscription (approval needed) | Paid |

Every keyword row stored by the system must carry `source` and `confidence` (`verified_gsc` | `keyword_planner_range` | `trends_relative` | `estimated_ai` | `hypothesis`).

### 4.2 Keyword clusters (hypotheses to validate)

| Cluster | Example seed terms (Zambian phrasing) | Target page type |
|---|---|---|
| Brand | peza, peza africa, peza zambia, peza shop, peza whatsapp | Home, About |
| Product | "{product} price in zambia" (existing title pattern, good), samsung a15 price zambia | Product |
| Category | phones in zambia, electronics shop lusaka, baby clothes zambia, auto parts lusaka | Category (needs real intro copy) |
| Transactional | buy … online zambia, cash on delivery zambia, delivery lusaka, order on whatsapp | Product, category |
| Informational | how to start selling online in zambia, mobile money tips, market prices today (existing `/market-prices`) | Stories, Market Prices |
| Local Zambia | lusaka, kitwe, ndola, livingstone, chipata + category | City pages **only** once real local supply/delivery exists (keep `CITIES={}` until then) |
| Long-tail | "day old chicks price zambia", "fertiliser price per bag zambia" | Product, Stories |
| Competitor | "{competitor} alternative", jiji zambia phones (monitor only; no comparison claims without proof) | Stories |
| Social | TikTok and Instagram hashtags (#zambiantiktok, #lusaka, #zambianbusiness), validated in TikTok Creative Center | Social content |
| Trends / seasonal | back to school (January), Christmas, Independence Day (24 Oct), farming season (Oct–Dec inputs) | Campaign pages, Stories |

Languages: English first. Bemba and Nyanja variants are worth testing in social and WhatsApp copy; search volume in those languages is Not yet verified.

### 4.3 Process

1. Week 1: verify Search Console, export 3 months of queries (there may be very little data, which is itself a finding).
2. Build the seed list from catalogue, categories and on-site search logs. Expand with autocomplete and Trends (Zambia). Get volume ranges from Keyword Planner.
3. Map one primary keyword per indexable URL (keyword→URL table) to avoid cannibalisation.
4. Monthly re-rank by **revenue per keyword** (from §7), not by volume.

---

## 5. Competitor research strategy

Real competitors to research. Presence is noted from general market knowledge, and their current activity in Zambia must be **re-verified** before any analysis is stored (Not yet verified):

| Tier | Candidates | Why |
|---|---|---|
| Zambia, marketplace / classifieds | Jiji Zambia, Facebook Marketplace and Zambian buy/sell Facebook groups | Where Zambian buyers search for and buy goods today |
| Zambia, retail with online presence | Game Zambia, Shoprite Zambia, Pick n Pay Zambia, local electronics and phone retailers | Category-level SERP competitors |
| Zambia, WhatsApp/social sellers | Instagram and TikTok shops in Lusaka/Copperbelt | Social discovery competitors |
| Africa | Jumia (Zambia presence to be verified; no live ZM store assumed), Takealot (SA), Kilimall | Business-model benchmarks; check whether they ship to ZM |
| International | Amazon, Temu, Shein, AliExpress (cross-border orders into Zambia) | Price and expectation benchmarks |

Method: (1) SERP sampling for the top 50 mapped keywords from a Zambian location (SERP API or manual VPN checks), recording who ranks; (2) look at competitors' structured data, page types and content gaps (look only, never copy); (3) Meta Ad Library and TikTok Creative Center for their ad messaging in Zambia; (4) store observations with date and URL. **Rules:** no scraping behind logins, no copying of text or images, no comparison claims ("cheaper than X") without dated, reproducible evidence.

---

## 6. Platform-by-platform plan

### 6.1 Google (Search, Shopping, Business Profile)
1. Verify Search Console (Domain property `peza.africa`) and Bing Webmaster Tools. Submit the sitemap.
2. Fix honesty issues (§0 items 1–3) **before** applying to Merchant Center. Fabricated ratings and stock photos risk suspension for misrepresentation (Inferred from Merchant Center policy).
3. Server-rendered body + `<a href>` links (§2). Category intro copy. `lastmod` + image sitemap.
4. Publish a return/refund policy, a contact page and shipping info → enable `MerchantReturnPolicy`.
5. Merchant Center: free listings first (no ad spend). Product feed generated from DB (only real, in-stock, real-photo products).
6. Google Business Profile: **only if** PEZA has a real address or service area that meets Google's guidelines (Not yet verified).

### 6.2 Facebook
- Meta Business Manager: verify the domain `shop.peza.africa`, create a Commerce catalogue from the same product feed (same eligibility rules), Pixel + Conversions API (server-side from order creation) for attribution.
- Organic: post drafts prepared by the system, published **only after human approval**.

### 6.3 Instagram
- Same catalogue → Instagram Shopping (eligibility in Zambia to be verified; Not yet verified). Link-in-bio with UTMs per placement. Product tagging only for real-photo products.

### 6.4 WhatsApp Business
- **The Meta/Infobip number setup and webhook are not touched.**
- Attribution only: (a) "Ask Seller"/"Chat" links get a short reference code in the prefilled text (e.g. `Ref: P36-ab12`), which maps to the visitor's stored session/UTMs; (b) when the bot receives a message containing a ref, it links `wa_phone` ↔ session; (c) Click-to-WhatsApp ads already include a `referral` object in Meta webhooks (`ctwa_clid`, `source_url`). Today `server/routes/whatsapp.ts` doesn't read it (Verified, no `referral` handling). Reading it is a read-only parser change, separate from the number setup, but still needs approval.
- Note: seller-specific `wa.me` numbers bypass PEZA's bot, so those enquiries can only be counted as clicks, not conversations (Inferred).

### 6.5 TikTok
- TikTok Business account, Pixel + Events API, catalogue (TikTok Shop availability in Zambia: Not yet verified, likely unavailable, so the plan is traffic + WhatsApp, not TikTok Shop).
- Content drafts (short video scripts from real products and Stories) need human approval before posting.

### 6.6 AI search (Google AI Overviews, Gemini, ChatGPT search, Perplexity, Copilot)
1. **Entity consistency:** one name, one description, one logo, one set of `sameAs` links across shop, www, Business Profile and social profiles. Remove "#1"/"leading" claims from www.
2. **Crawlability for non-JS bots** (§1.11): the server-rendered body is the single biggest AI-search lever.
3. Keep robots.txt open to `OAI-SearchBot`, `PerplexityBot`, `Googlebot`. Decide separately (owner's call) whether to allow *training* crawlers (`GPTBot`, `Google-Extended`, `CCBot`, `ClaudeBot`).
4. Add `/llms.txt`: a plain-language summary of what PEZA is, delivery/payment facts, and links to category, policy and Stories pages. Low cost; impact unproven (Inferred). Treat it as hygiene, not a ranking factor.
5. Factual, citable content: delivery costs (`/shipping`), market prices (`/market-prices`), buying guides in Stories, all dated and sourced.
6. Measure: monthly manual prompt checks ("where to buy X in Zambia online", "is Peza legit") in each assistant, logged with date and answer text. There is no reliable API for this; treat results as qualitative.

### 6.7 www.peza.africa (brand site)
- Remove unsubstantiated "#1"/"leading" claims (copy change, needs approval).
- Fix its sitemap (remove 404 blog URLs and `/dashboard`) and change the `/shop` redirect 307→308.
- Decide on the long-term domain strategy: keep www as the brand/about site that links to the shop, or 301 everything to shop. Owner decision; out of scope for code here (different project, `peza-platform`).

---

## 7. Sales attribution design (top priority)

Goal: answer "which keyword / platform / campaign / product produced **revenue** (and repeat revenue)", across web checkout **and** WhatsApp orders.

### 7.1 Funnel and identifiers

```
Discovery            Landing                    Engagement                     Conversion                Revenue
(Google, FB, IG,  →  session row:          →    events: product_view,     →   order (web or WA)   →    order status
 TikTok, WA,         utm_*, referrer,           category_view,                 carries session_id        delivered + paid
 AI, direct)         gclid/fbclid/ttclid,       add_to_cart, wa_click          + first/last touch        → repeat purchase
                     landing_path, device       (with ref code)                                          (same customer)
```

- **visitor_id**: first-party cookie (`pz_vid`, random UUID, 13 months), set by our own server/JS. No third-party trackers needed for core attribution.
- **session_id**: new session after 30 minutes inactivity or a new UTM/click ID.
- **Touch capture** (on first page load of a session): `utm_source/medium/campaign/term/content`, `gclid`, `gbraid`, `wbraid`, `fbclid`, `ttclid`, `document.referrer` host, landing path. Referrer classification: google.* → organic search, facebook/instagram/l.facebook.com → social, t.co, tiktok.com, chatgpt.com / perplexity.ai / gemini.google.com → AI referral, wa.me/whatsapp → WhatsApp, none → direct.
- **Keyword:** organic keywords are *not* in the referrer (Google withholds them). Keyword-level revenue therefore comes from **joining landing page × date with Search Console query data** (probabilistic, labelled "estimated"), plus `utm_term` for paid campaigns (exact).

### 7.2 Linking WhatsApp enquiries to sessions
- Every PEZA WhatsApp link gets a short ref (`P{productId}-{4 chars of session}`) in the prefilled message.
- Bot inbound handler: regex the ref → insert `attribution_links(session_id, wa_phone)`. The bot already creates `channel='whatsapp'` orders with `wa_phone` (Verified schema), so WA orders join back to the session.
- CTWA ads: parse the `referral` object (`ctwa_clid`, `source_id`, `source_url`) into the same table.
- Honest limits: if a user deletes the ref text, or messages a seller's own number, the enquiry is counted as "WhatsApp (unattributed)".

### 7.3 Data model (new tables; additive migrations only)

```sql
attribution_sessions (id uuid pk, visitor_id uuid, profile_id uuid null, started_at timestamptz,
  source text, medium text, campaign text, term text, content text, click_id_type text, click_id text,
  referrer_host text, channel_group text, landing_path text, device text, country text)
attribution_events (id bigserial pk, session_id uuid, type text, product_id int null, category_slug text null,
  path text, value_k numeric null, created_at timestamptz)          -- product_view, category_view, add_to_cart, wa_click, checkout_start
attribution_links (session_id uuid, wa_phone text null, profile_id uuid null, linked_at timestamptz, method text) -- 'ref_code' | 'login' | 'ctwa'
order_attribution (order_id int pk references orders, first_session_id uuid, last_session_id uuid,
  first_channel text, last_channel text, campaign text, model text default 'last_non_direct')
```
- `orders` stays untouched except for an optional nullable `session_id` column (additive, no backfill). Checkout and payments logic stay unchanged; attribution is written in a separate, failure-tolerant insert after order creation.
- **Privacy:** no raw IPs stored (country only), the phone is already stored on orders, a cookie notice line is added, and data is purged after 25 months. Zambia's Data Protection Act 2021 applies; the consent wording needs owner/legal review (Not yet verified).

### 7.4 Revenue definitions
- **Revenue** = `orders.total` where `payment_status='paid'` (or `status='delivered'` for cash on delivery). The definition needs owner confirmation of the status values.
- **Repeat purchase** = a second paid order by the same `user_id` (web) or `wa_phone` (WhatsApp).
- Attribution models shown: last non-direct click (default), first touch, and linear, side by side and labelled.
- Platform pixels (Meta CAPI, TikTok Events API, GA4 Measurement Protocol) receive server-side `Purchase` events with the order value, so the ad platforms optimise on real sales. Credentials are required (§10).

---

## 8. Automation architecture

**Principles:** reuse `server/routes/cron.ts` (`guarded()` + `CRON_SECRET` + `?dry=1`), store every run in a `job_runs` table (UTC timestamps; display in Africa/Lusaka, UTC+2, no DST), and write any data change to `admin_audit_log`. Jobs **produce recommendations and drafts**; nothing publishes or changes production content without an admin clicking Approve.

Vercel Cron runs in UTC, so Lusaka 06:00 = `0 4 * * *`.

| Cadence (Lusaka) | UTC cron | Job | Module | Writes |
|---|---|---|---|---|
| Daily 06:00 | `0 4 * * *` | Pull Search Console (queries × pages, 3-day lag) | Analytics | `gsc_daily` |
| Daily 06:15 | `15 4 * * *` | Pull GA4 / Meta / TikTok spend + conversions (only if connected) | Analytics | `channel_daily` |
| Daily 06:30 | `30 4 * * *` | Technical crawl: fetch sitemap URLs, check status, title, canonical, JSON-LD, broken `wa.me`/images | Technical | `seo_issues` |
| Daily 07:00 | `0 5 * * *` | Attribution rollup: sessions → orders → revenue by channel/campaign/product | Analytics | `attribution_daily` |
| Weekly Mon 07:00 | `0 5 * * 1` | Keyword opportunities (GSC positions 5–20, CTR gaps) + Gemini clustering | Keyword | `keyword_opportunities` |
| Weekly Mon 07:30 | `30 5 * * 1` | Product SEO: thin descriptions, missing real photos, missing category → draft fixes (Gemini) | Product / Content | `seo_drafts` (status `pending_review`) |
| Weekly Wed 07:00 | `0 5 * * 3` | Social drafts from top-revenue products and new Stories | Social | `social_drafts` |
| Weekly Fri 07:00 | `0 5 * * 5` | Competitor SERP sample (top 50 keywords) | Competitor | `serp_snapshots` |
| Monthly 1st 07:00 | `0 5 1 * *` | PSI/CWV baseline (5 URLs × mobile/desktop), AI-search manual-check reminder, monthly report | Technical / Director | `cwv_runs`, report |
| Monthly 1st 08:00 | `0 6 1 * *` | "SEO director" summary: what moved revenue, top 5 actions, needs approval | Director | `seo_reports` |

- **Gemini** (`GEMINI_API_KEY`, optional, already used on PR #7) is used for research: clustering, draft descriptions, content outlines. Output is always stored as a draft with `model`, `prompt_version`, `created_at`. If the key is absent, jobs skip AI steps and still run the data steps.
- **Claude Code** is used for engineering: migrations, jobs, dashboard, tests. Not used as a runtime dependency.
- Vercel Hobby/Pro cron limits and the 30 s `maxDuration` apply. Heavy jobs batch and resume from cursor (Inferred; the plan tier is Not yet verified).
- **Local module** (city pages, Business Profile) stays dormant until real local data exists.

---

## 9. Dashboard design (admin console, `/admin/growth`)

Only real, connected data. Each card has three states: **Not connected** (with a "how to connect" checklist link), **Connected, no data yet**, and **Data**, always with "Source · last updated (Lusaka time)".

1. **Revenue by channel** (top): table and bar of channel group → sessions, WA enquiries, orders, revenue (K), repeat revenue; attribution-model switcher.
2. **Campaigns**: utm_campaign → spend (if ad platform connected) → orders → revenue → ROAS. Spend column is "Not connected" otherwise.
3. **Products that sell**: product → views, WA clicks, add-to-carts, orders, revenue, top source.
4. **Keywords → revenue** (estimated, labelled): GSC query → clicks → landing page → attributed revenue (join on page × date).
5. **Search performance**: GSC clicks, impressions, CTR, position trend.
6. **Technical health**: open `seo_issues` by severity, last crawl time, CWV last run.
7. **Approval queue**: drafts (product copy, social posts, Stories outlines) with Approve / Edit / Reject. Approve writes to `admin_audit_log`.
8. **Integrations panel**: Search Console, GA4, Merchant Center, Meta, TikTok, PSI key, each with status checked by a live API call, never assumed.

Uses the existing admin components (`Stat`, `Card`, `Empty`, `PageHeader`) and tRPC admin router patterns (Verified they exist in `Overview.tsx`).

---

## 10. Database and integration requirements

### 10.1 New tables (all additive, reversible migrations; nothing dropped or altered destructively)
`attribution_sessions`, `attribution_events`, `attribution_links`, `order_attribution`, `job_runs`, `gsc_daily`, `channel_daily`, `attribution_daily`, `seo_issues`, `keyword_opportunities` (with `source`, `confidence`), `serp_snapshots`, `seo_drafts`, `social_drafts`, `cwv_runs`, `seo_reports`, `integration_status`, later `reviews` (verified-purchase only). Plus optional nullable `orders.session_id`.

Migration numbering must start after the opportunities PR's pending `0020` (coordinate after PR #7 merges).

### 10.2 Integrations: exact requirements

| Integration | What we need from the owner | Approval | Status |
|---|---|---|---|
| Google Search Console API | DNS TXT verification on `peza.africa` (Domain property); Google Cloud project with Search Console API enabled; service account added as a user (Restricted is enough) on the property; env `GSC_SERVICE_ACCOUNT_JSON`, `GSC_PROPERTY=sc-domain:peza.africa` | Owner adds DNS record + user | Not connected (Verified: no code) |
| PageSpeed Insights API | API key from the same Cloud project; env `PAGESPEED_API_KEY` | Owner creates key | Not connected; keyless quota failed today (Verified) |
| GA4 | GA4 property + web stream (Measurement ID `G-…`); Measurement Protocol API secret; for reporting, the Data API + service account with Viewer role; env `GA4_MEASUREMENT_ID`, `GA4_API_SECRET`, `GA4_PROPERTY_ID` | Owner creates property; cookie notice approved | Not connected |
| Google Merchant Center | MC account, verified + claimed `shop.peza.africa`, shipping and return settings, Content API / Merchant API access via the same service account | Requires return policy page + real photos first | Not connected |
| Google Business Profile | Real verifiable address or service area; Business Profile API access (needs Google application/approval) | Owner verifies listing | Not yet verified whether a profile exists |
| Meta (Facebook/Instagram) | Business Manager, verified domain, Pixel ID, Conversions API access token (system user), Catalogue ID; env `META_PIXEL_ID`, `META_CAPI_TOKEN`, `META_CATALOG_ID`. **Separate from the WhatsApp Cloud API token, which stays untouched.** | Owner; Pixel needs cookie notice | Not connected |
| TikTok | TikTok Business Center, Pixel ID, Events API access token, Catalogue (if available in ZM) | Owner | Not connected |
| Bing Webmaster Tools | Verification (can import from GSC) | Owner | Not connected |
| Gemini | `GEMINI_API_KEY` (exists in env per brief; usage cap to agree) | Owner sets budget | Present on PR #7 only (Verified on branch, not on main) |

No integration will be reported as working until a live production API call succeeds and is shown in the Integrations panel.

---

## 11. Staged roadmap

Each stage ships as its own PR with tests, preview deploy, and owner approval before merge (merge = production deploy).

| Stage | Contents | Depends on | Production impact |
|---|---|---|---|
| **0. Honesty fixes** (1–2 days) | Hide rating stars and review counts until real reviews exist; remove "⭐ 4.8 Verified Seller", the fake countdown, and "Easy Returns" until a policy exists; stop the importer copying third-party ratings; decide what to do with the 295 demo products shown to shoppers. | Owner approval of copy | UI copy only; no data deleted |
| **1. Measurement foundation** (≈1 week) | Attribution tables + capture (visitor/session/UTM/click IDs/referrer), WA ref codes, order_attribution write after order creation (non-blocking), `job_runs`, Integrations panel, `/admin/growth` with "Not connected" states | Stage 0 (optional), migration slot after PR #7 | Additive DB migration; small script on every page |
| **2. Google connection** (≈3 days of engineering + owner setup time) | GSC + PSI connectors, daily GSC pull, CWV baseline, technical crawler job | Owner: DNS TXT, service account, PSI key | New cron jobs |
| **3. Crawlability** (≈1 week) | Server-rendered body fragment (H1, price, description, breadcrumb + related `<a href>`) in `api/page.ts`; convert nav/cards to `<Link>`; loading state in ProductDetail (removes the soft-404); stable keyword H1 on home; sitemap lastmod + images + `is_active` filter; extra categories; `Disallow: /api/`; `/llms.txt`; Organization `sameAs` | Stage 2 baseline (to measure the effect) | Changes HTML for all pages; needs careful testing of checkout pages |
| **4. Content and catalogue quality** (ongoing) | Return policy, contact, category intros; real seller photos workflow; Gemini-drafted descriptions → approval queue; publish first Stories | Owner/policy decisions; sellers | Content changes only after approval |
| **5. Commerce feeds and pixels** | Merchant Center feed, Meta catalogue + CAPI, TikTok Pixel + Events API, GA4 MP purchase events | Stages 0, 1, 4 (real photos and policies); owner credentials | Third-party scripts; consent notice |
| **6. Automation and director reports** | Keyword, competitor, social-draft, and monthly report jobs; approval workflows | Stages 1–2 | Drafts only |
| **7. Reviews system** | Verified-purchase reviews after delivered orders (WhatsApp request via outbox), moderation, then `AggregateRating` schema | Real orders | New feature |

### Risks and dependencies
- **Very low traffic and orders (4 orders total, Verified):** attribution dashboards will be mostly empty for weeks. That is expected and must not be "filled in".
- Fabricated ratings already indexed via rendered pages: Google may already associate them with the site (Inferred). Removing them quickly limits the risk.
- Merchant Center/Meta catalogue approval blocked until real photos and policies exist.
- Server-rendered body must match the React output closely, or users see a flash. It needs visual QA on mobile.
- The PR #7 migration `0020` must merge first, or the numbering conflicts.
- Owner time for Google/Meta/TikTok account setup is the critical path, not engineering.
- `www.peza.africa` lives in a different project/repo, so fixes there need a separate change.
- Data-protection consent wording needs owner/legal sign-off.

---

## 12. Approval-required list (nothing here happens without explicit owner approval)

- ❌ Any social media posting (Facebook, Instagram, TikTok, WhatsApp status/broadcasts). The system only drafts.
- ❌ Production config changes (Vercel env vars, domains, redirects, `vercel.json` crons) outside an approved PR.
- ❌ Changing product prices, names, descriptions, images or stock in the live DB (drafts → approval queue only).
- ❌ Any ad spend (Google Ads, Meta, TikTok) or creating paid campaigns.
- ❌ Buying backlinks, link schemes, fake reviews, fake social proof, or "#1/leading" claims.
- ❌ Any change to the WhatsApp Business number, Meta/Infobip provider setup, templates or webhook configuration. (Reading CTWA `referral` data in the inbound handler is a code change and goes to approval separately.)
- ❌ Destructive DB changes (drops, deletes, rewrites of orders/customers/products/payments). Only additive migrations are planned.
- ❌ Merging any PR to `main` (= production deploy) without approval; no direct deploys.
- ❌ Changes to checkout, payment or order-placement logic. Attribution writes happen beside it and never block it.
- ❌ Deleting or unpublishing demo products (owner decision in Stage 0).
- ❌ Editing `www.peza.africa` (separate project).
- ❌ Touching the `feat/peza-opportunities` branch or migration `0020` (since merged to `main` as PR #7).

---

## 13. Addendum: the "Omnichannel SEO Intelligence Engine" directive, checked against this audit

The owner's directive covers five modules (technical SEO, keyword intelligence, product SEO automation, social SEO, AI search), daily, weekly and monthly automation, a dashboard, approvals and attribution. It was checked against the facts above before any code was written. Branch `feat/seo-engine` (worktree `peza-africa-seo`) holds the result. How it works and how to run it: `docs/SEO_ENGINE.md` in that branch.

### 13.1 Where the directive was adapted, and why

| Directive asks for | What was built | Why |
|---|---|---|
| Keyword volumes, difficulty, CPC | Real Search Console queries with their real metrics. Seed and Gemini terms stored as **hypotheses**, with metric fields left empty. A manually added volume must name its source. | There is no paid keyword data source. The directive also says "never fabricate keyword metrics". |
| Rank tracking | Average position from Search Console only. | Same reason. A rank-tracking API is a future, paid decision. |
| Automatic product description updates | Template titles, meta descriptions, H1s and image alt text. Optional AI description, rejected by a fact checker if it adds any number or claim that isn't in the source. Everything waits in the approval queue. A live description changes only on explicit approval, and the old text is kept for rollback. | 324 of 325 descriptions are thin. AI text written from thin input is where invented features come from. |
| Publishing to Facebook, Instagram, TikTok and WhatsApp | Drafts with UTM links, approval, then a person posts and marks it posted. | No social API is connected or approved. WhatsApp number setup is off-limits. |
| Merchant Center, Business Profile, Meta and TikTok pixels | Listed in the Integrations panel as "not built", with the blockers. | No real photos, no return policy, eligibility not confirmed, no cookie notice. A pixel without a consent notice is a compliance risk. |
| GA4 as the source of truth | First-party attribution (sessions, events, WhatsApp ref codes, order links) as the base. GA4 is optional and deduplicated by `transaction_id`. | Most sales are expected through WhatsApp, which GA4 cannot see. The site had no analytics at all. |
| "AI search optimisation" | `/llms.txt`, server-rendered body text and links, structured data from real fields. No made-up citations, no FAQ answers that weren't approved. | The directive forbids manipulative AI-search tactics. Crawlers previously saw an empty body. |
| A separate dashboard app | Admin → Growth → SEO & growth, inside the existing admin. | Reuses admin auth and the audit log. No new infrastructure. |

### 13.2 Honesty fixes made alongside (storefront)

- Removed the hard-coded "⭐ 4.8 Verified Seller", the card star ratings (built from fabricated `review_count`), the fake countdown, "Easy Returns", and the "Top Rated" sort and minimum-rating filter.
- These were UI changes only. The fabricated rating data in the database is **not** deleted; that needs owner approval.

### 13.3 Phase reports

**Phase 1: audit and plan.** This document, sections 0–12.

**Phase 2: engine (branch `feat/seo-engine`, PR open, not merged).**
- **Implemented:** attribution (web and WhatsApp), optional GA4, server-rendered bodies, `/llms.txt`, technical audit, Search Console / GA4 Data / PageSpeed clients, keyword store, product SEO proposals with fact checking, social drafts, approval workflow with audit log, reports, 3 Lusaka-time crons, and a 9-tab dashboard.
- **Database:** migration `0021_seo_engine.sql`. It only adds tables and can be re-run safely. It is **not applied**.
- **Tests:** all unit tests pass. A one-off PGlite integration run (not committed) exercised every job and dashboard call on real Postgres. It covered WhatsApp ref → order link, approve → override published, applying a description with the old text kept, and the social approve → posted flow. Type-check and build are clean.
- **Outstanding dependencies:** the environment variables listed in `SEO_ENGINE.md` §2; Search Console access for the service account; GA4 property; PageSpeed key; Gemini key (optional).
- **Known limit:** `/` is served by Vercel as a static file, so the home page gets no server-rendered body.
- **Approval required:**
  1. Apply migration 0021.
  2. Merge the PR (a production deploy).
  3. Set the environment variables.
  4. Decide on demo products and the fabricated rating data.
  5. Publish a return policy.
  6. Add a cookie notice before GA4 or any pixel.
  7. Fix `www.peza.africa`.
  8. ~~Settle the order with PR #7~~: done. PRs #7 and #8 were merged to `main` first, and `main` was merged into this branch. Conflicts in `vercel.json` crons, routers and admin navigation were resolved by keeping both sides, and the tests were re-run (218 passing). Migration 0021 follows 0020.

**Phases 3+ (not started):**
- Merchant Center feed (after real photos and a return policy).
- Meta and TikTok CAPI (after a consent notice and accounts).
- Reading CTWA `referral` data in the WhatsApp webhook (a separate approval, because it touches the inbound handler).
- Build-time home page body.
- Rank tracking if a paid source is approved.

---

## Appendix A: raw evidence (reproducible)

- Googlebot-UA fetches (08:59 UTC): `/` 200 2,444 B; `/robots.txt` 200; `/sitemap.xml` 200 (46 URLs); `/electronics` 200; `/stories` 200; `/about` 200; `/does-not-exist-xyz` 404 noindex; `/llms.txt` 404; `/shop?cat=fashion` 200 canonical `/fashion`; `/cart` 200 noindex; `/product/36` 200 with Product + Breadcrumb JSON-LD; `/product/999999` 404.
- Bundle: `/assets/index-CLTUzXV2.js` 957,738 B raw / 285,543 B compressed; CSS 29,822 B compressed.
- Response headers: `Server: Vercel`, `X-Vercel-Id: cpt1::…` (Cape Town edge), HSTS 2 years, HTML `s-maxage=600, stale-while-revalidate=86400`.
- Read-only SQL (Supabase): 325 active products, 295 demo, 325 with `review_count>0`, 325 Unsplash images, 0 real photos, 324 descriptions under 80 chars, 30 indexable products across 8 categories, 4 orders (all `channel='web'`), 0 published stories, 15 active categories, no `reviews` table.
- Browser (mobile emulation, warm cache): home rendered DOM has 1 `<a href>`, 257 `<button>`, 153 `<img>` (9 without alt), H1 = banner title; product 36 shows "4.6 (19 reviews)", "⭐ 4.8 Verified Seller", "Easy Returns".
- Code at `origin/main`: `api/page.ts`, `api/sitemap.ts`, `server/lib/seo.ts`, `server/routes/cron.ts`, `src/App.tsx`, `src/pages/Home.tsx:99,160-225`, `src/pages/ProductDetail.tsx:19-30,113-127,179-181`, `src/components/WhatsAppButton.tsx`, `db/schema.ts`.
- PSI API: HTTP 429 "Quota exceeded … Queries per day" (keyless).
