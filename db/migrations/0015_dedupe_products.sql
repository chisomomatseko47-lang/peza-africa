-- Remove duplicate products created by re-running 0002_expanded_catalog_seed.sql
-- (it had no conflict guard, so every run inserted the whole catalogue again).
--
-- A duplicate = same owner (vendor_id, or vendor name for unowned rows),
-- same name (case-insensitive) and same image. The oldest row (lowest id) is
-- kept. Order history is preserved: order_items are pointed at the kept row
-- before the copies are deleted.
--
-- Run "preview" first, check the numbers, then run the rest.
-- Safe to re-run.

-- preview: how many copies would be removed, per product
-- select lower(trim(name)) as product, coalesce(vendor_id::text, vendor) as owner, count(*) - 1 as copies
-- from products group by 1, 2, image having count(*) > 1 order by copies desc;

begin;

create temporary table product_dupes on commit drop as
select id, keep_id
from (
  select id,
         min(id) over (partition by coalesce(vendor_id::text, 'vendor:' || vendor), lower(trim(name)), image) as keep_id
  from products
) ranked
where id <> keep_id;

update order_items oi
set product_id = d.keep_id
from product_dupes d
where oi.product_id = d.id;

delete from products p
using product_dupes d
where p.id = d.id;

commit;
