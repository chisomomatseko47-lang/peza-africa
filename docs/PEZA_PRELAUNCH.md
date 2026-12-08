# Peza Pre-Launch Checklist and Deployment Guide

Launch model: **Cash on Delivery is the only live payment method.** Airtel Money and MTN MoMo show "Coming Soon".
Single backend: the shop (`peza-africa`, shop.peza.africa) owns products, vendors, orders, the WhatsApp bot and the retry queue, all on the shop database.

## 1. Database (already applied on project gdepfxbqjcwerahdqrnx)

| Migration | What it does |
|---|---|
| `orders_payment_status` | `orders.payment_status` (pending / collected / failed / refunded) |
| `orders_payment_method_check_match_app` | `orders.payment_method` limited to CASH_ON_DELIVERY, AIRTEL, MTN, ZAMTEL, WALLET (the app rejects all but COD) |
| `notification_outbox` | Outbox table + `claim_notification_batch()` for safe retries |

## 2. Vercel environment variables (project `peza-africa`)

Names only. Values go in Vercel, never in git.

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | Supabase transaction pooler (port 6543) for project gdepfxbqjcwerahdqrnx |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | yes | Same project. Server only |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | yes | Same project. Browser |
| `META_WA_PHONE_NUMBER_ID` | yes | WhatsApp number id |
| `META_WA_ACCESS_TOKEN` | yes | Permanent system-user token |
| `META_WA_APP_SECRET` | yes | Webhook signature check. Without it the webhook returns 503 |
| `META_WA_VERIFY_TOKEN` | yes | Same value you type into Meta |
| `CRON_SECRET` | yes | Without it the cron route returns 500 (fails closed) |
| `PEZA_OPS_WHATSAPP` | yes | Gets every order alert and covers vendors with no phone |
| `WHATSAPP_PROVIDER` | no | `meta` (default) or `infobip` |
| `META_GRAPH_VERSION` | no | Defaults to v21.0. Update if Meta retires it |
| `PEZA_ENABLE_WALLET_TOPUP` | no | Leave unset at launch |

Do not leave a real `DATABASE_URL` without the Supabase keys: the server refuses to start (by design).

## 3. Meta WhatsApp setup

1. Callback URL: `https://shop.peza.africa/api/whatsapp`. Verify token = `META_WA_VERIFY_TOKEN`. Subscribe to the `messages` field.
2. Create these **utility** templates in Meta Business Manager (language: English). Variables are positional.

| Template name | Suggested body |
|---|---|
| `peza_order_vendor_new` | New Peza order {{1}}: {{2}}. Deliver to {{3}}. Total {{4}}. Customer phone {{5}}. Payment: Cash on Delivery. |
| `peza_order_buyer_confirm` | Your Peza order {{1}} is confirmed. Total {{2}}. Payment: {{3}}. Please pay when your order arrives. |
| `peza_order_ops_alert` | Peza ops: order {{1}}: {{2}}. Deliver to {{3}}. Total {{4}}. Customer {{5}}. |

Until a template is approved, notifications stay queued and retry; no attempt is wasted while the provider is not configured.
Free-form bot replies work inside the buyer's own 24-hour conversation window.

## 4. Retry queue trigger (Vercel Hobby only allows daily crons)

Endpoint: `GET` or `POST https://shop.peza.africa/api/cron/retry-queue` with header `Authorization: Bearer <CRON_SECRET>`.
Expected: no header or wrong header returns 401; correct header returns JSON `{ processed, sent, failed, dead, remaining }`.

**Recommended: Supabase pg_cron + pg_net** (enable both extensions first):

```sql
select vault.create_secret('PASTE_CRON_SECRET_HERE', 'peza_cron_secret');

select cron.schedule('peza-retry-queue', '*/5 * * * *', $$
  select net.http_get(
    url := 'https://shop.peza.africa/api/cron/retry-queue',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'peza_cron_secret')
    )
  );
$$);
```

Check runs in `cron.job_run_details` and responses in `net._http_response`.
Alternatives: a GitHub Actions `schedule` job with `curl --fail`, or cron-job.org with the header set in its dashboard.

## 5. Five-minute smoke test

Run after deploying. Mark each PASS or FAIL.

1. **API alive:** open `https://shop.peza.africa/api/health`. Expect `{"ok":true}`.
2. **Web COD order:**
   - Sign in, add a product, open Cart.
   - Cash on Delivery is selected and locked. Airtel Money and MTN MoMo show "Coming Soon" and cannot be clicked.
   - Enter an address and a number like `0977 123 456`, then Checkout.
   - Expect the success toast and the order in My Orders with status "processing".
3. **Vendor notification:** within a minute `PEZA_OPS_WHATSAPP` (and the vendor, if the product has a phone) receives the order message. In Supabase run `select status, last_error from notification_outbox order by created_at desc limit 5;` (`sent` is good; `failed` with `template` errors means a template is not approved yet).
4. **WhatsApp bot:** from a phone, message the Peza number "hi". Expect the menu. Reply `1`, pick a category, pick an item, `CHECKOUT`, an address, `YES`, `CONFIRM`. Expect "Order placed" and the order in the `orders` table with `channel = 'whatsapp'`.
5. **Cron:** `curl -i https://shop.peza.africa/api/cron/retry-queue` returns 401; with the Bearer header returns 200.
6. **Rider flow (if riders exist):** claim and mark an order delivered; `payment_status` becomes `collected`.

## 6. Rollback

Vercel > project > Deployments > pick the last good deployment > Promote to Production. Database changes are additive and safe to leave in place.

## 7. Known gaps (not launch blockers)

- The old www bot (`peza-platform`) still talks to a separate database. Point Meta at the shop webhook and stop using it for orders.
- No AI fallback in the new bot (menu, search and checkout only).
- Mobile money, wallet top-ups and layby are intentionally off.
