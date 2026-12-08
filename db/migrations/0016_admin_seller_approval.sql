-- Admin console: seller approval and product visibility.
--
-- profiles.seller_status: null = never applied to sell,
--   pending -> approved | rejected, approved <-> suspended.
-- Only approved sellers' products are shown to shoppers and the WhatsApp bot.
-- PEZA's own stock (vendor_id is null) is always shown.
-- products.is_active lets an admin hide one listing without touching the seller.
--
-- Existing sellers (role vendor, or anyone who already lists products) are
-- approved here so nothing disappears from the shop on deploy.
--
-- Safe to re-run.

alter table profiles
  add column if not exists seller_status text,
  add column if not exists seller_applied_at timestamptz,
  add column if not exists seller_reviewed_at timestamptz,
  add column if not exists seller_reviewed_by uuid references profiles(id),
  add column if not exists seller_review_note text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_seller_status_check') then
    alter table profiles add constraint profiles_seller_status_check
      check (seller_status is null or seller_status in ('pending', 'approved', 'rejected', 'suspended'));
  end if;
end $$;

alter table products add column if not exists is_active boolean not null default true;

update profiles p
set seller_status = 'approved', seller_reviewed_at = now()
where p.seller_status is null
  and (p.role = 'vendor' or exists (select 1 from products pr where pr.vendor_id = p.id));

create index if not exists idx_profiles_seller_status on profiles(seller_status) where seller_status is not null;
create index if not exists idx_products_vendor_active on products(vendor_id, is_active);
create index if not exists idx_orders_created_at on orders(created_at desc);
