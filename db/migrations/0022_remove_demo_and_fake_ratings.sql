-- Owner request 2026-12-07: remove demo products and fake reviews.
-- Already applied in production on 2026-12-07 (Supabase migration
-- remove_demo_products_and_fake_ratings_20261207). Kept here so other
-- environments match. Safe to re-run.
--
-- Rollback: original values are in products_backup_20261207
--   update products p set is_active = b.is_active, rating = b.rating, review_count = b.review_count
--   from products_backup_20261207 b where b.id = p.id;

create table if not exists products_backup_20261207 as
  select id, slug, is_active, rating, review_count, now() as backed_up_at from products;
alter table products_backup_20261207 enable row level security;

-- Unpublish, not delete: order lines reference some demo products.
update products set is_active = false where slug like 'demo-%' and is_active;

-- There is no reviews table, so every stored rating and review count was fabricated.
update products set rating = 0, review_count = 0 where rating <> 0 or review_count <> 0;
alter table products alter column rating set default 0;
