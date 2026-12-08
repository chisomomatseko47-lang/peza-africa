-- One-way sync of WhatsApp-bot sellers/products into the shop catalog.
-- See docs/BOT_CATALOG_SYNC.md. Safe to re-run.
--
-- source_ref ties a shop row to its row in the bot's database:
--   profiles.source_ref = 'wa-bot:<businesses.id>'
--   products.source_ref = 'wa-bot:<bot_products.id>'
-- A plain unique index (NULLs never collide) so the sync can upsert on it.

alter table profiles add column if not exists source_ref text;
alter table products add column if not exists source_ref text;
alter table products add column if not exists source_synced_at timestamptz;

create unique index if not exists uq_profiles_source_ref on profiles(source_ref);
create unique index if not exists uq_products_source_ref on products(source_ref);
