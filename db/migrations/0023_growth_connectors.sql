-- Growth connectors: Search Console index status, GA4 acquisition, Meta and TikTok
-- insights and catalogue status.
--
-- Additive only: new tables, nothing existing is changed. Requires 0021_seo_engine.sql.
-- RLS on with no policies, so the public Supabase API cannot read or write them.
-- Safe to re-run. Applied to production 2026-12-07 with the owner's approval.

-- Sitemaps as Google reports them (latest check per sitemap).
create table if not exists seo_gsc_sitemaps (
  path text primary key,
  last_submitted timestamptz,
  last_downloaded timestamptz,
  is_pending boolean not null default false,
  warnings integer not null default 0,
  errors integer not null default 0,
  submitted integer not null default 0,
  indexed integer,                          -- null = Google did not report it (never 0 by default)
  checked_at timestamptz not null default now()
);

-- URL Inspection API results (history kept; latest row per URL is current).
create table if not exists seo_url_inspections (
  id bigserial primary key,
  url text not null,
  inspected_at timestamptz not null default now(),
  verdict text,                             -- PASS, PARTIAL, FAIL, NEUTRAL
  coverage_state text,
  indexing_state text,
  robots_txt_state text,
  page_fetch_state text,
  last_crawl_time timestamptz,
  google_canonical text,
  user_canonical text,
  error text
);
create index if not exists seo_url_inspections_url_idx on seo_url_inspections (url, inspected_at desc);

-- GA4 Data API rows, one per day x source x medium x campaign x landing page.
-- Revenue of record stays first-party (orders); ga4 revenue is a cross-check only.
create table if not exists ga4_acquisition_daily (
  date date not null,
  source text not null,
  medium text not null,
  campaign text not null,
  landing_page text not null,
  sessions integer not null default 0,
  users integer not null default 0,
  key_events numeric not null default 0,
  purchases integer not null default 0,
  ga4_revenue numeric not null default 0,
  fetched_at timestamptz not null default now(),
  primary key (date, source, medium, campaign, landing_page)
);
create index if not exists ga4_acquisition_daily_campaign_idx on ga4_acquisition_daily (source, medium, campaign, date);

-- Platform insight values exactly as the platform API returned them.
create table if not exists social_insights (
  platform text not null,                   -- facebook, instagram, tiktok
  account_id text not null,
  date date not null,                       -- Africa/Lusaka day the value describes
  metric text not null,
  value numeric not null,
  fetched_at timestamptz not null default now(),
  primary key (platform, account_id, date, metric)
);

-- Profile snapshot per check (followers, media count...).
create table if not exists social_profiles (
  id bigserial primary key,
  platform text not null,
  account_id text not null,
  checked_at timestamptz not null default now(),
  profile jsonb not null default '{}',
  errors jsonb not null default '[]'        -- metrics the API rejected, with its message
);
create index if not exists social_profiles_platform_idx on social_profiles (platform, checked_at desc);

create table if not exists social_catalog_status (
  id bigserial primary key,
  platform text not null,                   -- meta, tiktok
  catalog_id text not null,
  checked_at timestamptz not null default now(),
  name text,
  product_count integer,
  detail jsonb not null default '{}',
  error text
);
create index if not exists social_catalog_status_idx on social_catalog_status (platform, checked_at desc);

alter table seo_gsc_sitemaps enable row level security;
alter table seo_url_inspections enable row level security;
alter table ga4_acquisition_daily enable row level security;
alter table social_insights enable row level security;
alter table social_profiles enable row level security;
alter table social_catalog_status enable row level security;
