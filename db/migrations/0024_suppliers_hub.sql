-- PEZA Suppliers Hub: cross-border B2B sourcing.
-- Supplier accounts + verification tiers, wholesale products with tiered
-- prices and carton specs, RFQs and binding quotes, deal-room chat, and
-- trade orders paid through escrow milestones with an append-only audit log.
--
-- Access model (same as the rest of PEZA): the browser never talks to these
-- tables. All reads and writes go through the tRPC server (server/routers/
-- trade.ts), which checks role and ownership. RLS is ENABLED with NO
-- policies, so the public Supabase REST API can neither read nor write them.
--
-- Money: USD amounts are numeric(14,2). Never store floats.
-- Safe to re-run. Applied to production 2026-12-07 at the owner's request (Supabase migration 0024_suppliers_hub).

-- ── Suppliers: from a directory row to a real account ────────────────────────
-- The legacy columns stay. `verified` (a bare boolean nobody had to prove)
-- and `rating` (a 4.5 default every row got) are no longer shown; the app
-- reads verification_tier and review_count instead.
alter table suppliers add column if not exists owner_id uuid references profiles(id) on delete set null;
alter table suppliers add column if not exists slug text;
alter table suppliers add column if not exists verification_tier text not null default 'unverified';
alter table suppliers add column if not exists verified_at timestamptz;
alter table suppliers add column if not exists verified_by uuid references profiles(id);
alter table suppliers add column if not exists business_type text not null default 'manufacturer';
alter table suppliers add column if not exists year_established integer;
alter table suppliers add column if not exists export_markets jsonb not null default '[]';
alter table suppliers add column if not exists languages jsonb not null default '["en"]';
alter table suppliers add column if not exists response_hours integer;
alter table suppliers add column if not exists review_count integer not null default 0;
alter table suppliers add column if not exists status text not null default 'active';
alter table suppliers add column if not exists created_at timestamptz not null default now();
alter table suppliers add column if not exists updated_at timestamptz not null default now();

update suppliers
   set slug = trim(both '-' from regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g')) || '-' || id
 where slug is null;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'suppliers_tier_check') then
    alter table suppliers add constraint suppliers_tier_check
      check (verification_tier in ('unverified', 'tier_1_registered', 'tier_2_exporter', 'tier_3_audited'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'suppliers_status_check') then
    alter table suppliers add constraint suppliers_status_check check (status in ('active', 'suspended'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'suppliers_business_type_check') then
    alter table suppliers add constraint suppliers_business_type_check
      check (business_type in ('manufacturer', 'trading_company', 'wholesaler', 'exporter'));
  end if;
end $$;
create unique index if not exists uq_suppliers_slug on suppliers(slug);
create unique index if not exists uq_suppliers_owner on suppliers(owner_id) where owner_id is not null;
create index if not exists idx_suppliers_tier on suppliers(verification_tier);

-- What a supplier sends to move up a tier. A person at PEZA reviews it;
-- a tier can never be bought (no payment column links here).
create table if not exists supplier_verifications (
  id serial primary key,
  supplier_id integer not null references suppliers(id) on delete cascade,
  submitted_by uuid not null references profiles(id) on delete cascade,
  requested_tier text not null,
  registration_number text not null,             -- company registration / business licence number
  tax_number text,                               -- e.g. China USCC, UAE TRN
  export_licence_number text,                    -- needed for tier 2+
  audit_report_ref text,                         -- needed for tier 3: auditor + report number
  contact_name text not null,
  contact_role text not null,
  contact_phone text not null,
  evidence_paths jsonb not null default '[]',    -- private storage paths, never public URLs
  status text not null default 'pending',
  review_note text,
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint supplier_verifications_tier_check check (requested_tier in ('tier_1_registered', 'tier_2_exporter', 'tier_3_audited')),
  constraint supplier_verifications_status_check check (status in ('pending', 'approved', 'rejected'))
);
create index if not exists idx_supplier_verifications_supplier on supplier_verifications(supplier_id);
create unique index if not exists uq_supplier_verifications_one_pending on supplier_verifications(supplier_id) where status = 'pending';

-- ── Wholesale products ───────────────────────────────────────────────────────
create table if not exists supplier_products (
  id serial primary key,
  supplier_id integer not null references suppliers(id) on delete cascade,
  title text not null,
  description text not null default '',
  category text not null,
  hs_code text,                                  -- digits only, 4 to 10
  images jsonb not null default '[]',
  moq integer not null,
  unit text not null default 'piece',
  unit_weight_kg numeric(10,3),
  units_per_carton integer,
  carton_length_cm numeric(8,1),
  carton_width_cm numeric(8,1),
  carton_height_cm numeric(8,1),
  carton_weight_kg numeric(10,3),
  incoterms jsonb not null default '["FOB"]',
  origin_port text,
  lead_time_days_min integer,
  lead_time_days_max integer,
  sample_available boolean not null default false,
  sample_price_usd numeric(14,2),
  status text not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint supplier_products_status_check check (status in ('draft', 'active', 'archived')),
  constraint supplier_products_moq_check check (moq >= 1),
  constraint supplier_products_hs_check check (hs_code is null or hs_code ~ '^[0-9]{4,10}$'),
  constraint supplier_products_lead_check check (lead_time_days_min is null or lead_time_days_max is null or lead_time_days_max >= lead_time_days_min)
);
create index if not exists idx_supplier_products_supplier on supplier_products(supplier_id);
create index if not exists idx_supplier_products_browse on supplier_products(status, category);

create table if not exists supplier_price_tiers (
  id serial primary key,
  product_id integer not null references supplier_products(id) on delete cascade,
  min_qty integer not null,
  max_qty integer,
  unit_price_usd numeric(14,2) not null,
  constraint supplier_price_tiers_qty_check check (min_qty >= 1 and (max_qty is null or max_qty >= min_qty)),
  constraint supplier_price_tiers_price_check check (unit_price_usd > 0),
  constraint uq_supplier_price_tiers unique (product_id, min_qty)
);

-- ── RFQs and binding quotes ──────────────────────────────────────────────────
create table if not exists rfqs (
  id serial primary key,
  buyer_id uuid not null references profiles(id) on delete cascade,
  supplier_id integer references suppliers(id) on delete set null,   -- set = sent to one supplier only
  product_id integer references supplier_products(id) on delete set null,
  title text not null,
  details text not null default '',
  category text not null,
  quantity integer not null,
  unit text not null default 'piece',
  target_unit_price_usd numeric(14,2),
  incoterm text not null default 'CIF',
  destination_city text not null default 'Lusaka',
  destination_country text not null default 'Zambia',
  needed_by date,
  status text not null default 'open',
  awarded_quote_id integer,
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rfqs_status_check check (status in ('open', 'awarded', 'closed', 'cancelled')),
  constraint rfqs_quantity_check check (quantity >= 1),
  constraint rfqs_incoterm_check check (incoterm in ('EXW', 'FOB', 'CIF', 'DDP'))
);
create index if not exists idx_rfqs_buyer on rfqs(buyer_id);
create index if not exists idx_rfqs_open on rfqs(status, category);

create table if not exists rfq_quotes (
  id serial primary key,
  rfq_id integer not null references rfqs(id) on delete cascade,
  supplier_id integer not null references suppliers(id) on delete cascade,
  submitted_by uuid not null references profiles(id),
  unit_price_usd numeric(14,2) not null,
  quantity integer not null,
  incoterm text not null,
  freight_usd numeric(14,2) not null default 0,
  insurance_usd numeric(14,2) not null default 0,
  lead_time_days integer not null,
  valid_until date not null,
  deposit_percent integer not null default 30,
  notes text not null default '',
  status text not null default 'submitted',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rfq_quotes_status_check check (status in ('submitted', 'withdrawn', 'accepted', 'declined')),
  constraint rfq_quotes_money_check check (unit_price_usd > 0 and freight_usd >= 0 and insurance_usd >= 0 and quantity >= 1 and lead_time_days >= 1),
  constraint rfq_quotes_deposit_check check (deposit_percent between 10 and 100),
  constraint rfq_quotes_incoterm_check check (incoterm in ('EXW', 'FOB', 'CIF', 'DDP')),
  constraint uq_rfq_quotes_supplier unique (rfq_id, supplier_id)
);
create index if not exists idx_rfq_quotes_rfq on rfq_quotes(rfq_id);

-- ── Trade orders, escrow milestones and their audit log ──────────────────────
create table if not exists trade_orders (
  id serial primary key,
  order_number text unique,
  buyer_id uuid not null references profiles(id),
  supplier_id integer not null references suppliers(id),
  rfq_id integer references rfqs(id) on delete set null,
  quote_id integer unique references rfq_quotes(id),
  product_id integer references supplier_products(id) on delete set null,
  title text not null,
  quantity integer not null,
  unit text not null default 'piece',
  unit_price_usd numeric(14,2) not null,
  goods_usd numeric(14,2) not null,
  freight_usd numeric(14,2) not null default 0,
  insurance_usd numeric(14,2) not null default 0,
  total_usd numeric(14,2) not null,
  incoterm text not null,
  destination_city text not null,
  lead_time_days integer,
  deposit_percent integer not null,
  status text not null default 'pending_deposit',
  tracking_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trade_orders_status_check check (status in ('pending_deposit', 'in_production', 'shipped', 'delivered', 'disputed', 'completed', 'cancelled')),
  constraint trade_orders_total_check check (total_usd = goods_usd + freight_usd + insurance_usd and total_usd > 0)
);
create index if not exists idx_trade_orders_buyer on trade_orders(buyer_id);
create index if not exists idx_trade_orders_supplier on trade_orders(supplier_id);
create index if not exists idx_trade_orders_status on trade_orders(status);

create table if not exists escrow_milestones (
  id serial primary key,
  order_id integer not null references trade_orders(id) on delete cascade,
  seq integer not null,
  kind text not null,
  label text not null,
  percent integer not null,
  amount_usd numeric(14,2) not null,
  status text not null default 'awaiting_funds',
  payment_ref text,                              -- bank / mobile-money reference PEZA matched the funds to
  funded_at timestamptz,
  funded_by uuid references profiles(id),
  settled_at timestamptz,
  settled_by uuid references profiles(id),
  constraint escrow_milestones_kind_check check (kind in ('deposit', 'balance')),
  constraint escrow_milestones_status_check check (status in ('awaiting_funds', 'funded', 'released', 'refunded')),
  constraint escrow_milestones_amount_check check (amount_usd > 0),
  constraint uq_escrow_milestones unique (order_id, seq)
);

-- Append-only: every status change and money movement on a trade order.
create table if not exists trade_order_events (
  id bigserial primary key,
  order_id integer not null references trade_orders(id) on delete cascade,
  actor_id uuid references profiles(id),
  actor_side text not null,
  action text not null,
  from_status text,
  to_status text,
  note text,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now(),
  constraint trade_order_events_side_check check (actor_side in ('buyer', 'supplier', 'admin', 'system'))
);
create index if not exists idx_trade_order_events_order on trade_order_events(order_id, created_at);

create or replace function trade_order_events_append_only() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'trade_order_events is append-only';
end $$;
drop trigger if exists trg_trade_order_events_append_only on trade_order_events;
create trigger trg_trade_order_events_append_only before update or delete on trade_order_events
  for each row when (pg_trigger_depth() = 0) execute function trade_order_events_append_only();

-- ── Deal room ────────────────────────────────────────────────────────────────
-- One thread per buyer + supplier + context ('product:12', 'rfq:5', 'direct').
-- When a quote on an RFQ is accepted, that RFQ's thread carries the order.
create table if not exists deal_threads (
  id serial primary key,
  buyer_id uuid not null references profiles(id) on delete cascade,
  supplier_id integer not null references suppliers(id) on delete cascade,
  context_key text not null,
  product_id integer references supplier_products(id) on delete set null,
  rfq_id integer references rfqs(id) on delete set null,
  trade_order_id integer references trade_orders(id) on delete set null,
  subject text not null,
  last_message_at timestamptz not null default now(),
  last_message_preview text not null default '',
  buyer_read_at timestamptz,
  supplier_read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint uq_deal_threads unique (buyer_id, supplier_id, context_key)
);
create index if not exists idx_deal_threads_supplier on deal_threads(supplier_id, last_message_at desc);
create index if not exists idx_deal_threads_buyer on deal_threads(buyer_id, last_message_at desc);

create table if not exists deal_messages (
  id bigserial primary key,
  thread_id integer not null references deal_threads(id) on delete cascade,
  sender_id uuid references profiles(id) on delete set null,
  sender_side text not null,
  kind text not null,
  body text not null default '',
  media_path text,                               -- private storage path; served as a short-lived signed URL
  media_mime text,
  media_seconds integer,
  quote_id integer references rfq_quotes(id) on delete set null,
  language text,
  translations jsonb not null default '{}',      -- { "zh": "…", "en": "…" } cache
  created_at timestamptz not null default now(),
  constraint deal_messages_side_check check (sender_side in ('buyer', 'supplier', 'system')),
  constraint deal_messages_kind_check check (kind in ('text', 'voice', 'image', 'video', 'quote', 'system')),
  constraint deal_messages_payload_check check (
    (kind = 'text' and length(body) > 0) or
    (kind in ('voice', 'image', 'video') and media_path is not null) or
    (kind = 'quote' and quote_id is not null) or
    (kind = 'system' and length(body) > 0)
  )
);
create index if not exists idx_deal_messages_thread on deal_messages(thread_id, created_at desc);

-- ── Lock the public API out (server-only access) ─────────────────────────────
alter table supplier_verifications enable row level security;
alter table supplier_products enable row level security;
alter table supplier_price_tiers enable row level security;
alter table rfqs enable row level security;
alter table rfq_quotes enable row level security;
alter table trade_orders enable row level security;
alter table escrow_milestones enable row level security;
alter table trade_order_events enable row level security;
alter table deal_threads enable row level security;
alter table deal_messages enable row level security;
