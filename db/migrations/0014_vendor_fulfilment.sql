-- Vendor fulfilment: each order item gets its own status so a multi-vendor
-- order can move forward one vendor at a time. The order's own status is
-- rolled up by the server (server/lib/fulfilment.ts):
--   all items shipped/delivered -> order shipped; all delivered -> delivered.
--
-- Safe to re-run.

alter table order_items
  add column if not exists fulfillment_status text not null default 'pending',
  add column if not exists fulfillment_updated_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'order_items_fulfillment_status_check') then
    alter table order_items add constraint order_items_fulfillment_status_check
      check (fulfillment_status in ('pending', 'packed', 'shipped', 'delivered', 'cancelled'));
  end if;
end $$;

-- Backfill from orders that already moved on (e.g. through the rider flow).
update order_items oi
set fulfillment_status = o.status, fulfillment_updated_at = now()
from orders o
where o.id = oi.order_id
  and o.status in ('shipped', 'delivered', 'cancelled')
  and oi.fulfillment_status = 'pending';

create index if not exists idx_order_items_product_status on order_items(product_id, fulfillment_status);
