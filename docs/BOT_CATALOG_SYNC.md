# WhatsApp bot catalog → shop.peza.africa sync

## Why

The live WhatsApp number (+260 573 322 357) is answered by the old Infobip bot in
`peza-platform-fresh`, on its own Supabase project (`omcqiterzqphavtfxhns`).
Sellers sign up and list products there (`businesses`, `bot_products`). None of
that is in the shop's database (`gdepfxbqjcwerahdqrnx`), so the bot can only
link buyers to shop category pages and search, never to the seller's own item.

This sync copies bot sellers and products into the shop catalog, one way, so
every listed bot product gets a real page at `https://shop.peza.africa/product/<id>`
that the bot can link to.

## Shape

```
 bot Supabase (omcq…)                    shop (peza-africa, gdep…)
 ───────────────────                     ─────────────────────────
 businesses ──────┐   GET (PostgREST,    profiles  (vendor, source_ref = wa-bot:<business uuid>)
 bot_products ────┼─▶ service role) ──▶  products  (source_ref = wa-bot:<product uuid>)
        ▲         │                          │
        └─────────┴── PATCH shop_product_id ◀┘  (only while the page is publicly visible)
```

* **Where it runs:** in the shop (`server/lib/botCatalogSync.ts`), exposed as
  `GET|POST /api/cron/bot-catalog`. The shop owns the target schema, its
  seller-approval rules and its test harness (PGlite with every migration),
  so the logic lives next to them. The bot only reads one column.
* **When:**
  * daily full run from Vercel cron (`45 4 * * *`; Hobby plans allow daily only),
  * immediately for one seller: the bot calls
    `POST /api/cron/bot-catalog?business=<uuid>` inside `after()` right after a
    seller adds a product, so it does not slow the reply,
  * by hand: `?dry=1` reports what would change and writes nothing.
* **Auth:** `Authorization: Bearer <CRON_SECRET>` (Vercel cron) or
  `Bearer <CATALOG_SYNC_SECRET>` (a separate secret given to the bot, so the
  shop's cron secret is not shared). Fails closed if `CRON_SECRET` is unset.

## Field ownership

| Shop field | Owner | Source / rule |
|---|---|---|
| `products.name`, `description`, `price` | **bot** | `bot_products.name` (trimmed), `description`, `price` (2 dp) |
| `products.image`, `real_photo` | **bot** | `image_url` → both; no photo → placeholder image, `real_photo` null |
| `products.category_slug`, `category_id` | **bot** | mapped from `bot_products.category`, else `businesses.category` (table below) |
| `products.vendor`, `whatsapp_number` | **bot** | business name; seller number normalised to E.164 |
| `products.is_active` | **bot** | true only if available, priced, mappable and the business is `active`; bot deletions → false |
| `products.stock`, `featured`, `is_deal`, `rating`, `review_count`, `compare_price`, `layby_months` | **shop** | DB defaults on insert, never touched again |
| `products.slug` | **shop** | set once on insert (`<name>-<uuid prefix>`) |
| `profiles.seller_status`, `role` | **shop** | new vendor → `approved` / `vendor` (`pending` with `BOT_SELLERS_AUTO_APPROVE=0`); never changed after |
| `profiles.business_name` | bot, first time only | set when empty; the shop may edit it later |
| `profiles.phone`, `name`, `address`, `business_type` | bot, on creation | from the business; shop-owned afterwards |
| `bot_products.shop_product_id` | **shop** (written back) | shop product id while the page is visible to the public, else null |

Moderation happens in the shop with the existing seller tools: suspending a
seller hides every synced product (the shop's `visibleProduct` rule) and the
next sync clears their `shop_product_id`, so the bot stops linking them. Do not
deactivate a synced product by hand in the shop; the next sync will turn it back
on if the seller still lists it. Suspend the seller instead.

## Category mapping

| Bot category | Shop slug |
|---|---|
| `food` | `groceries` |
| `fashion` | `fashion` |
| `agriculture` | `agro` |
| `hardware` | `home` |
| `beauty` | `beauty` |
| `retail` | none: listed without a category, shows on `/shop` and in search |
| `services` | **not listed**: the shop checkout is for delivered goods |
| anything else / empty | not listed (counted as `category:<x>` in `skipped`) |

`/shop` is the all-products page, not a category slug, which is why `retail`
gets `category_slug = null` rather than `"shop"`. The bot's own "browse online"
links (`SHOP_CATEGORY_PATH` on the seller-tools branch) already send
retail/services to `/shop`.

## Images

`products.image` is NOT NULL. A product with a seller photo uses it for both
`image` and `real_photo` (the shop shows its "✓ REAL PHOTO" badge). A product
without one gets `https://shop.peza.africa/images/product-photo-coming-soon.svg`
(a neutral "Photo coming soon / Ask the seller" card, never a stock photo of some
other item) and `real_photo = null`. When the seller later adds a photo in the
bot, the next sync replaces it.

Caveat: WhatsApp and Facebook link previews ignore SVG `og:image`s, so a shared
link to a no-photo product previews with title only. A PNG placeholder would fix
that if it matters.

## Idempotency

* Each shop row stores its source uuid in `source_ref` (unique index, migration
  `0022`). Re-runs update in place; inserts use `ON CONFLICT (source_ref)`, so
  the daily run and a bot-triggered run racing each other cannot duplicate.
* Rows that already match are skipped (`unchanged`), so a no-op run writes nothing.
* A vendor is found by `source_ref`, then by WhatsApp number (a shopper who
  already has a shop account is adopted, not duplicated), then created.
* Products are never deleted (orders reference them); they are deactivated.
* A targeted run (`?business=`) only deactivates that seller's products.

## Seller approval: auto-approved (decided 2026-12-07)

The shop only shows products from sellers whose `seller_status = 'approved'`.
Bot sellers are **approved automatically** when the sync first creates or adopts
their shop profile, so their products go live on the first sync and the bot can
link them straight away. They are unvetted: review them after the fact in the
admin seller list and suspend anyone who shouldn't be selling; suspension hides
all their products and the bot stops linking them at the next sync.

The sync never overrides a decision already made in the shop (an adopted
profile that was rejected or suspended stays that way). To go back to admin
review before listing, set `BOT_SELLERS_AUTO_APPROVE=0` on the shop: new bot
sellers then arrive as `pending` in the admin queue.

## Rollout (nothing below has been done)

1. **Shop DB** (`gdepfxbqjcwerahdqrnx`): apply `db/migrations/0022_bot_catalog_sync.sql`.
   Order matters less than usual: the sync defines its own table views, so the
   rest of the shop keeps working even if the code ships first, but the sync
   route will error until the migration is in.
2. **Bot DB** (`omcqiterzqphavtfxhns`): apply
   `peza-platform-fresh/supabase/006_shop_catalog_link.sql`
   (`bot_products.shop_product_id`). Without it the sync still lists products
   but reports `writeBack: "column missing"` and the bot sends no product links.
3. **Shop env (Vercel):** `BOT_SUPABASE_URL=https://omcqiterzqphavtfxhns.supabase.co`,
   `BOT_SUPABASE_SERVICE_ROLE_KEY`, `CATALOG_SYNC_SECRET` (new random value),
   optional `BOT_SELLERS_AUTO_APPROVE=0` to require admin approval.
4. **Bot env (Vercel):** the same `CATALOG_SYNC_SECRET`; optional `SHOP_BASE_URL`.
5. Deploy the shop, run `GET /api/cron/bot-catalog?dry=1` with the cron secret and
   read the counts, then run it for real. Then skim the new sellers in the admin
   seller list and suspend any that shouldn't be live.
6. Deploy the bot.

## Limits

* Each run reads every bot business and product and writes changed rows one at a
  time. Fine for hundreds of products inside the 30 s function limit; past a few
  thousand, batch the writes or add `updated_at` to the bot tables and sync
  incrementally.
* Approval in the shop reaches the bot at the next sync (daily, or the seller's
  next product change), not instantly.
* Sold-out toggles in the bot (seller-tools branch) should also call
  `requestShopSync(bizId)`; until they do, the daily run catches them.
