# PEZA Africa — shop.peza.africa

Zambia-first marketplace: retail shop, WhatsApp commerce, rider delivery, Opportunities (jobs), Stories, and the
**B2B Suppliers Hub** (cross-border wholesale sourcing). React 19 + Vite frontend, Hono + tRPC backend on Vercel,
Postgres on Supabase via Drizzle, Supabase Auth. Marketing site www.peza.africa is a separate project.

## Commands

| Command | Use |
|---|---|
| `npm run dev` | Vite dev server; tRPC served from `/api/*` (`server/app.ts`) |
| `npm run check` | `tsc -b` across app, node and server configs. Must be clean. |
| `npm run lint` | ESLint. 0 errors required; existing warnings are tolerated, don't add new ones. |
| `npm test` | Vitest: unit tests + `server/test/*.int.test.ts` against PGlite (real Postgres in WASM, every migration applied) |
| `npx vitest run <file>` | One test file (int tests take ~5–30 s to boot PGlite) |
| `npm run build` | Production build |

Run `check`, `lint`, `test`, and `build` before calling work done. No DB or env vars are needed for tests.

## Layout

```
src/pages/            Route pages (App.tsx holds the route table; most pages are lazy())
src/pages/suppliers/  Suppliers Hub UI: ui.tsx (kit), format.ts (helpers), Discover, Directory, ProductPage,
                      Rfqs, DealRoom, TradeOrders, Sell (supplier dashboard + product editor), LandedCost
src/pages/admin/      Admin console (/admin/*), own UI kit in admin/ui.tsx; Trade.tsx = Suppliers Hub desk
server/router.ts      Root tRPC router; one file per router in server/routers/
server/lib/           Server utilities: sql.ts (rows/one), rateLimit.ts (limit), storage.ts, ai.ts, translate.ts
shared/               Pure logic used by BOTH server and app (no I/O). Unit-tested. e.g. shared/trade.ts
db/schema.ts          Drizzle mirror of the tables
db/migrations/        Plain numbered SQL, applied in order. The source of truth for the schema.
api/                  Vercel serverless entry points
```

## Conventions

- **Data access is server-only.** The browser never queries Postgres; every table has RLS ENABLED with NO policies.
  All reads/writes go through tRPC procedures that check `ctx.user` role and ownership. Keep it that way.
- **Newer routers use raw SQL** via `rows<T>(db, sql\`…\`)` / `one<T>()` from `server/lib/sql.ts`. Cast money to
  `::text` and dates you want as strings to `::text` in SELECTs so postgres-js and PGlite return the same shape.
- **Migrations:** add the next `NNNN_description.sql`, make it safe to re-run (`if not exists`, guarded
  constraints in `do $$` blocks), enable RLS on new tables, and mirror new tables in `db/schema.ts` so drizzle-kit
  never proposes dropping them. `server/test/migrations.int.test.ts` applies all of them; 0013 is expected to fail
  outside Supabase.
- **Auth levels:** `publicProcedure`, `protectedProcedure` (signed in), and admin checks (`role === "admin"`).
  Demo/preview auth only exists when Supabase creds AND `DATABASE_URL` are absent — never weaken that guard.
- **Rate-limit** anything that writes or costs money: `await limit(ctx.db, key, max, windowMs)`.
- **Uploads** are data URLs validated by declared type AND file signature (`server/lib/storage.ts`). Private files
  (verification evidence, deal-room media) live in private buckets and are served as short-lived signed URLs.
- **Notifications:** insert into `notifications` (in-app). Admin actions also write `admin_audit_log`.
- **Optional AI** (`GEMINI_API_KEY`): features must work without it and fail soft (`getAi().generate` returns null).
- **Tests** for routers drive `appRouter.createCaller({ user, db, ip })` against `createTestDb()`.

## Zambia conventions

- Kwacha shows as `K1,250.00` via one formatter (`src/lib/money.ts` `formatK`, or `formatNgwee` in shared/trade).
  Never format money inline, never do float maths on money: work in integer cents/ngwee.
- Phones: E.164 `+260…` via `libphonenumber-js` (`server/lib/phone.ts`). Never log full numbers.
- Time zone `Africa/Lusaka`: store UTC, display local. Mobile-first (test at 375 px), plain short English, and every
  empty state gives a next step.

## Suppliers Hub invariants (`shared/trade.ts`, `server/routers/trade.ts`, migration 0024)

- **Verification tiers:** `unverified` → `tier_1_registered` → `tier_2_exporter` → `tier_3_audited`. Only an admin
  approving a `supplier_verifications` row raises a tier. Tier 2 needs an export licence number, tier 3 an audit
  reference. Products are public, and suppliers can quote or be messaged, only at tier 1+. A verified supplier can't
  rename itself. The legacy `suppliers.verified` and `rating` columns are not trusted for display; use
  `verification_tier` and show a rating only when `review_count > 0`.
- **Price tiers:** the first tier starts exactly at the MOQ; tiers are contiguous; only the last is open-ended; unit
  price never rises with quantity (`validateTiers`). `priceForQuantity` enforces the MOQ. Product-linked RFQs must
  meet the MOQ. All USD columns are `numeric(14,2)`.
- **Quotes are binding:** accepting one (buyer only, quote still valid by Lusaka date, RFQ open) atomically creates a
  `trade_orders` row (`total = goods + freight + insurance`, DB-checked), escrow milestones (`planMilestones`, balance
  absorbs rounding), declines the other quotes, awards the RFQ and links the RFQ's deal thread to the order.
- **Order states** (`canTransition` is the single rule, used by server and UI):
  `pending_deposit → in_production` (admin, deposit funded; `confirmFunds` on the deposit does this automatically) ·
  `in_production → shipped` (supplier/admin, balance funded, tracking ref required) · `shipped → delivered`
  (buyer/admin) · `delivered → completed` (buyer/admin; releases funded escrow) · buyer/supplier may dispute from
  production/shipped (buyer also from delivered) with a reason · only admin resolves `disputed` · `pending_deposit →
  cancelled` (any party, reason; refunds funded escrow). `completed` and `cancelled` are final.
- **Escrow is a ledger, not a payment rail.** No money moves in code. PEZA staff record funds received (with a
  bank/mobile-money reference) via `confirmFunds`; release/refund on completion/cancellation is recorded and paid out
  by the trade desk. Don't add automatic payouts without a provider integration and webhook verification.
- **Audit:** every order change writes `trade_order_events`, which is append-only (a DB trigger rejects UPDATE and
  DELETE; cascades from deleting a whole order still work). Admin actions also write `admin_audit_log`.
- **Deal room:** one thread per buyer + supplier + context (`product:<id>`, `rfq:<id>`, `direct`). Only those two
  parties can read or post. Quote cards are `kind = 'quote'` messages pointing at `rfq_quotes`. Translation goes
  through `server/lib/translate.ts`, is cached per language in `deal_messages.translations`, and is "off" without
  `GEMINI_API_KEY`. Media is at most 3 MB (Vercel's 4.5 MB body limit) in the private `deal-media` bucket. The UI
  polls every 8 s, because Supabase Realtime can't see RLS-locked tables.
- **Landed cost** (`landedCost`): CIF = goods + freight + insurance (insurance defaults to 1% of goods + freight
  when blank); VDP = CIF × FX (ZMW); duty on VDP; excise on VDP + duty; import VAT (16% default) on VDP + duty +
  excise; plus clearing and local delivery. All rates and the FX rate are editable. It's an estimate: label it so
  and point to the HS code and ZRA assessment.

## Don't

- Don't call the Supabase REST API from the browser for data, or add RLS policies that open tables to anon/authenticated.
- Don't show fabricated ratings, reviews, verification or "online" status.
- Don't put secrets in code or `VITE_*` vars. `SUPABASE_SERVICE_ROLE_KEY` is server-only.
- Don't rewrite unrelated modules in a feature pass. The retail order/wallet/payment flow (`placeOrder`,
  `paymentWebhook`) is separate from trade orders.
