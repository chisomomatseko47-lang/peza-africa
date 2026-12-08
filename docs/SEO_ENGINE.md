# Peza SEO & growth engine

How it works, how to switch it on, and how to roll it back. The audit and the plan behind it are in `docs/SEO_AUDIT_AND_PLAN.md`.

Core rule: the engine **suggests**. It does not publish anything to the shop or to social media until an admin approves it in **Admin → Growth → SEO & growth**. Anything that depends on an external API shows "not connected" until the API is set up and a live check passes.

## 1. What ships in this branch

| Area | What it does | Where |
|---|---|---|
| First-party attribution | Visitor and session IDs (localStorage), UTM tags, click IDs and the referrer, classified into a channel group. Beacons go to `POST /api/t`. | `shared/attribution.ts`, `src/lib/attribution.ts`, `server/routes/track.ts` |
| WhatsApp attribution | Every WhatsApp link carries a ref code (`PZ-{productId}-{CODE}`) in the prefilled text. The daily job matches incoming `wa_messages` to that code and links the WhatsApp order to the session it came from. | `engine.ts` → `linkWhatsAppOrders` |
| Web order attribution | When a web checkout succeeds, the cart calls `attribution.linkOrder`. Checkout and payment code are not changed. | `server/routers/attribution.ts`, `src/pages/Cart.tsx` |
| GA4 (optional) | Loads only when `VITE_GA4_MEASUREMENT_ID` is set. Each `purchase` is sent once per `transaction_id`, so a refresh cannot count it twice. | `src/lib/ga4.ts` |
| Server-rendered body | Category, product, story and static pages now include real links and text inside `#root` for crawlers. React replaces it when the page loads. | `api/page.ts`, `server/lib/seo.ts` |
| `/llms.txt` | A plain description of the shop for AI search tools. It contains only facts that are already on the site. | `api/llms.ts` |
| Technical audit | Crawls the sitemap and internal links. Checks status codes, titles, descriptions, H1s, canonicals, noindex, duplicates, robots.txt and broken links, then scores site health. | `server/seo/audit.ts` |
| Search Console / GA4 Data / PageSpeed | Pull real queries, channel data and Core Web Vitals. | `server/seo/searchConsole.ts`, `analytics.ts`, `pagespeed.ts` |
| Keywords | Search Console queries are stored with their real metrics. Catalogue seed terms are stored as **hypotheses**, with no volume. Gemini expansion (optional) is also labelled as a hypothesis. Opportunity scores are only computed from real data. | `server/seo/keywords.ts` |
| Product SEO proposals | Template titles, meta descriptions, H1s and image alt text, built only from facts in the product row. An optional AI description is rejected if it adds any number or claim that isn't already in the source. | `server/seo/productSeo.ts` |
| Social drafts | Facebook post, Instagram caption and alt text, TikTok hook and on-screen text, and a WhatsApp catalogue item, each with UTM links. These are drafts only: nothing posts automatically. | `server/seo/social.ts` |
| Dashboard | Overview, sales attribution, keywords, approvals, technical, content & social, competitors, automation, integrations. | `src/pages/admin/Seo.tsx`, `server/routers/seo.ts` |

Storefront honesty fixes in the same branch:
- Removed the hard-coded "4.8 Verified Seller" line, the star ratings on cards, the fake countdown, "Easy Returns", and the "Top Rated" sort and minimum-rating filter.
- Category chips, bottom navigation and product names are now real links.
- The product page shows a loading state instead of briefly flashing "not found".

## 2. Switching it on (each step needs approval)

1. **Apply the migration.** ✅ Applied to production on 2026-12-07, with the owner's approval: 16 tables, RLS on, no policies. For another environment, run `db/migrations/0021_seo_engine.sql` in the Supabase SQL editor.
   - It only adds tables and can be re-run safely. It changes no existing tables.
   - Until it is applied, the dashboard shows "SEO tables not installed", tracking beacons are dropped silently, and the storefront works as before.
2. **Merge the PR.** Merging deploys to production. The three crons start on the next schedule.
3. **Environment variables** (Vercel → peza-africa → Settings → Environment Variables). All are optional; each one turns on one feature.

| Variable | Turns on | Notes |
|---|---|---|
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Search Console and GA4 Data API | Raw JSON or base64. Add the service account's email as a user in Search Console (restricted is enough) and as a Viewer on the GA4 property. Server only. |
| `GSC_SITE_URL` | Search Console property | Default `sc-domain:peza.africa`. Use `https://shop.peza.africa/` if that is the verified property. |
| `GA4_PROPERTY_ID` | GA4 channel report | Numeric property ID, not the `G-` ID. |
| `VITE_GA4_MEASUREMENT_ID` | GA4 tag in the browser | `G-XXXX`. Public by design. Add a cookie notice first (see the audit). |
| `PAGESPEED_API_KEY` | Monthly Core Web Vitals | The keyless quota returns 429 from Vercel. |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | Keyword hypotheses and AI description drafts | Default model `gemini-2.5-flash`. Every output still goes through the fact check and the approval queue. |

`CRON_SECRET` is already set and protects the cron endpoints. No credential is ever sent to the browser except the GA4 measurement ID, which is public.

4. Open **Integrations** in the dashboard and press **Check now**. Each integration shows connected, configured, not connected or not built, together with the steps still missing.

## 3. Schedules (Africa/Lusaka = UTC+2)

| Cron (UTC) | Lusaka | Jobs |
|---|---|---|
| `0 4 * * *` → `/api/cron/seo-daily` | 06:00 daily | technical_audit, search_console_pull, keyword_sync, whatsapp_order_links, competitor_monitor |
| `15 4 * * *` → `/api/cron/seo-sync` | 06:15 daily | gsc_index_status, ga4_pull, social_insights (own cron so each run stays inside the 30-second function limit) |
| `30 4 * * 1` → `/api/cron/seo-weekly` | 06:30 Monday | keyword_seed, keyword_research, product_seo_proposals, social_drafts, content_opportunities, catalog_status, weekly_report |
| `30 5 1 * *` → `/api/cron/seo-monthly` | 07:30 on the 1st | core_web_vitals, monthly_report |

- Every run writes a row to `seo_job_runs`: status, duration, and the error if it failed.
- A job whose integration is missing records `skipped` with the reason. It never invents data.
- Any job can be run by hand from **Automation → Run now**.

## 4. Approval workflow

- Items arrive in `seo_approvals` with status `pending`.
- **Product SEO, approved:** in one transaction, the title, meta description, H1 and image alt are written to `seo_product_overrides`. `api/page.ts` then uses them in the page head and body.
  - The product's own `description` is changed only if the admin also ticks "apply description", and only if the proposal actually contains one.
  - Every approval writes to `admin_audit_log`.
- **Social draft, approved:** only the status changes. Someone posts it by hand, then presses **Mark as posted**. There is no auto-posting, because no social API is connected.
- **Rejected or superseded** items are kept for history.

## 5. Avoiding double counting

- A web order is linked once, through `order_attribution` (primary key `order_id`).
- A WhatsApp order is linked only when it has no row yet. Method: `wa_ref`.
- Client-sent `purchase` beacons are ignored. Purchase events are written by the server only.
- The GA4 `purchase` event is deduplicated by `transaction_id` in localStorage. GA4 also deduplicates by `transaction_id` on its side.
- Keyword → revenue figures are labelled **estimated**. They split landing-page revenue by query clicks and are not exact attribution.

## 6. Known limits

- **Home page.** `/` is served as the static `dist/index.html` by Vercel's file system before any rewrite runs. It keeps its static head, but gets no server-rendered body. A build-time step that writes the body into `index.html` would fix this. Not done yet.
- **Platform tables in production only.** `orders.channel`, `orders.wa_phone` and `wa_messages` exist in production but not in the repo migrations. The WhatsApp link job relies on them. The Meta webhook stores inbound messages with `direction = 'in'`. The job reads that value as well as `'inbound'`.
- **Infobip inbound.** `server/routers/paymentWebhook.ts` writes to `infobip_messages`, but that table does not exist in production (checked 2026-12-07). WhatsApp ref codes that arrive through Infobip are therefore not stored or linked. This was already the case before this branch, and this branch does not change it.
- **Not built** (and why):
  - Merchant Center: needs real photos and a return policy.
  - Business Profile: eligibility not confirmed.
  - Meta and TikTok pixels / CAPI: need accounts and a cookie notice.
  - Social auto-posting: needs API approval.
  - Rank tracking and keyword volumes: need a paid data source.
- **WhatsApp.** The Infobip / Meta number setup is not touched. Ref codes only change the prefilled message text.

## 7. Rollback

- **Code.** Revert the merge commit, or redeploy the previous production deployment in Vercel (instant).
- **Product SEO override.** Delete its row from `seo_product_overrides`; the page goes back to the default head. If a description was applied, the `seo.apply_product` entry in `admin_audit_log` keeps the old text in `detail.previousDescription`, so it can be put back.
- **Tables.** They are new and nothing else depends on them. Leaving them in place is harmless. To remove them, drop the `seo_*` and `attribution_*` tables and `order_attribution`, but only with approval, because that deletes their data.
- **Crons.** Remove the three `seo-*` entries from `vercel.json`.

## 8. Tests

`npm test` covers:
- attribution parsing and ref codes
- the beacon route
- audit checks
- keyword scoring
- the product fact checker
- social drafts
- JWT signing
- engine helpers
- body rendering and overrides

Before this PR, every job and dashboard query was also run against real Postgres (PGlite) in a one-off integration test. That test is not committed.

## 9. Growth connectors (Search Console index, GA4, Meta, TikTok)

These read data only. They never post, publish or change anything on Google, Meta or TikTok. Their tables come from `db/migrations/0023_growth_connectors.sql`, which only adds new tables and **is not applied yet**. Until it is, the new tabs say "not installed" and the jobs record `skipped`.

| Connector | Daily or weekly job | Stored in | Dashboard tab |
|---|---|---|---|
| Search Console sitemaps + URL Inspection | `gsc_index_status` (06:15) | `seo_gsc_sitemaps`, `seo_url_inspections` | Search & index |
| GA4 Data API: sessions, users, key events, purchases and revenue by date, source, medium, campaign and landing page | `ga4_pull` (06:15, re-pulls the last 4 days) | `ga4_acquisition_daily` | Analytics |
| Facebook Page, Instagram, TikTok account insights | `social_insights` (06:15) | `social_insights`, `social_profiles` | Social |
| Meta and TikTok catalogue status | `catalog_status` (Mondays) | `social_catalog_status` | Social |

**How the data is joined:**
- GA4 rows are matched to Peza's own sessions and orders on source / medium / campaign and on landing page.
- **Revenue always comes from Peza orders.** GA4 revenue is shown only as a cross-check, so a sale is never counted twice.
- Referral traffic from Facebook, Instagram, TikTok and WhatsApp is measured first-party, so it works before any platform API is connected.

**Rules that keep it honest:**
- A value the API doesn't return stays empty; it is never estimated. Search Console's "indexed" count is shown as "not reported" when Google leaves it out.
- Meta and TikTok rename insight metrics. Each metric is requested on its own, and any metric the API rejects is listed in the dashboard with the platform's exact error. Fix it by changing the metric list variables below.

### Credentials to obtain (all server-side, set in Vercel)

| Variable | Needed for | How to get it |
|---|---|---|
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Search Console, URL Inspection, GA4 | Google Cloud: create a project and a service account, enable the **Search Console API** and the **Google Analytics Data API**, then create a JSON key. Paste the JSON (or base64) into Vercel. |
| `GSC_SITE_URL` (optional) | Search Console | Default `sc-domain:peza.africa`. Verify the domain property with a DNS TXT record, then add the service-account email as a user (Restricted is enough). |
| `GSC_INSPECT_DAILY` (optional) | URL Inspection | URLs inspected per day. Default 20; the Google quota is about 2,000 per day. |
| `GA4_PROPERTY_ID` | GA4 reporting | Numeric property ID (Admin → Property details), not the `G-` ID. Give the service account **Viewer** on the property. |
| `VITE_GA4_MEASUREMENT_ID` | GA4 tag on the shop | `G-…` from the web data stream. Public by design. Approve a cookie notice first. |
| `META_ACCESS_TOKEN` | Facebook, Instagram, catalogue | Meta Business Manager → Business settings → System users → generate a token for a Meta app with `pages_read_engagement`, `read_insights`, `instagram_basic`, `instagram_manage_insights` and `catalog_management`. The app needs App Review for these permissions and must be in Live mode. **Separate from the WhatsApp token**: the connector never reads WhatsApp/Infobip settings. |
| `META_PAGE_ID` | Facebook Page insights | Page → About → Page transparency, or the Graph API Explorer. |
| `META_IG_USER_ID` | Instagram insights | The Instagram professional account must be linked to the Page. The ID is the Page's `instagram_business_account` field. |
| `META_CATALOG_ID` | Meta catalogue status | Commerce Manager → catalogue settings. A catalogue needs real product photos before listing products. |
| `META_GRAPH_VERSION`, `META_PAGE_METRICS`, `META_IG_METRICS` (optional) | Meta | Defaults: `v23.0`, `page_post_engagements,page_views_total,page_daily_follows_unique`, `reach,views,profile_views,website_clicks,accounts_engaged`. Change them if Meta retires a metric. |
| `TIKTOK_ACCESS_TOKEN`, `TIKTOK_BUSINESS_ID` | TikTok account insights | TikTok for Business developer portal: create an app approved for the Business (account) API scopes, then have the Peza TikTok Business account authorise it. The OAuth result gives the access token and business ID. |
| `TIKTOK_BC_ID`, `TIKTOK_CATALOG_ID` | TikTok catalogue status | TikTok Business Center ID and catalogue ID. Check catalogue and TikTok Shop availability for Zambia first. |
| `TIKTOK_ACCOUNT_FIELDS` (optional) | TikTok | Default `followers_count,profile_views,video_views,likes,comments,shares`. |

After setting variables, use **Integrations → Test connections**. Each connector then shows its live result, or the exact error from Google, Meta or TikTok.

**Not built, on purpose:**
- Meta Pixel / Conversions API and TikTok Pixel / Events API. They send visitor data to the platforms, so they wait for an approved cookie notice.
- Any posting or publishing.
