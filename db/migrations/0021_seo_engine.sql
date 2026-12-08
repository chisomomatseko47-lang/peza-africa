-- PEZA SEO engine: attribution, keyword intelligence, technical audits,
-- approvals, automation history and reports.
--
-- Additive only: new tables, no changes to existing tables or data.
-- Numbered 0021 so it applies after the PEZA Opportunities migrations
-- (0018-0020). It does not depend on them, so it can also be applied on its own.
--
-- The server talks to these tables directly; RLS is on with no policies so
-- the public Supabase API can't read or write them.
--
-- Safe to re-run.

-- ---------------------------------------------------------------- attribution

-- One row per visit (30 minutes of inactivity or a new campaign starts a new one).
create table if not exists attribution_sessions (
  id uuid primary key,
  visitor_id uuid not null,
  ref_code text not null,                 -- short code put in WhatsApp messages
  profile_id uuid references profiles(id) on delete set null,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  channel_group text not null,            -- organic_search, paid_search, social, whatsapp, ai_search, referral, email, direct
  source text,                            -- google, facebook, instagram, tiktok, whatsapp, chatgpt...
  medium text,
  campaign text,
  term text,
  content text,
  click_id_type text,                     -- gclid, fbclid, ttclid, ...
  click_id text,
  referrer_host text,
  landing_path text,
  device text
);
create index if not exists attribution_sessions_visitor_idx on attribution_sessions (visitor_id, started_at desc);
create index if not exists attribution_sessions_started_idx on attribution_sessions (started_at desc);
create unique index if not exists attribution_sessions_ref_idx on attribution_sessions (ref_code);

create table if not exists attribution_events (
  id bigserial primary key,
  session_id uuid not null references attribution_sessions(id) on delete cascade,
  type text not null,                     -- page_view, product_view, category_view, add_to_cart, wa_click, checkout_start, purchase
  path text,
  product_id integer,
  category_slug text,
  value numeric,
  order_id integer,
  created_at timestamptz not null default now()
);
create index if not exists attribution_events_session_idx on attribution_events (session_id);
create index if not exists attribution_events_type_time_idx on attribution_events (type, created_at desc);
create index if not exists attribution_events_product_idx on attribution_events (product_id) where product_id is not null;

-- Which visit an order came from. Written beside checkout, never inside it.
create table if not exists order_attribution (
  order_id integer primary key references orders(id) on delete cascade,
  session_id uuid references attribution_sessions(id) on delete set null,
  method text not null,                   -- checkout (web) | wa_ref (WhatsApp ref code)
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------- keyword intelligence

create table if not exists seo_keyword_clusters (
  id serial primary key,
  name text not null unique,
  type text not null,                     -- product, category, informational, local, brand, competitor, social
  description text,
  created_at timestamptz not null default now()
);

-- Metrics stay null until a real source provides them. source + confidence
-- say where every row came from; nothing is ever estimated silently.
create table if not exists seo_keywords (
  id serial primary key,
  keyword text not null unique,
  intent text not null default 'unknown', -- transactional, commercial, informational, navigational, local, unknown
  cluster_id integer references seo_keyword_clusters(id) on delete set null,
  target_platform text not null default 'google',
  target_url text,
  search_volume integer,
  volume_source text,                     -- keyword_planner, gsc, ... (null = not verified)
  competition text,
  difficulty integer,
  difficulty_source text,
  position numeric,                       -- average Google position from Search Console
  impressions integer,
  clicks integer,
  opportunity_score numeric,
  conversion_relevance text not null default 'unknown', -- high, medium, low, unknown
  source text not null,                   -- gsc, catalog, site_search, gemini, manual
  confidence text not null,               -- verified, estimated, hypothesis
  notes text,
  last_updated timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists seo_keywords_cluster_idx on seo_keywords (cluster_id);

-- Search Console rows, one per day x query x page.
create table if not exists seo_search_snapshots (
  date date not null,
  query text not null,
  page text not null,
  clicks integer not null default 0,
  impressions integer not null default 0,
  ctr numeric not null default 0,
  position numeric not null default 0,
  source text not null default 'gsc',
  primary key (date, query, page)
);
create index if not exists seo_search_snapshots_page_idx on seo_search_snapshots (page, date);

-- ------------------------------------------------------------ competitor intel

create table if not exists seo_competitors (
  id serial primary key,
  name text not null unique,
  url text,
  market text not null default 'zambia',  -- zambia, africa, international
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists seo_competitor_observations (
  id bigserial primary key,
  competitor_id integer not null references seo_competitors(id) on delete cascade,
  observed_at timestamptz not null default now(),
  url text,
  kind text not null,                     -- serp_rank, page_check, ad, social, note
  detail jsonb not null default '{}',
  source text not null
);

-- -------------------------------------------------------- technical SEO audits

create table if not exists seo_audits (
  id bigserial primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  pages_checked integer not null default 0,
  score integer,
  summary jsonb not null default '{}'
);

create table if not exists seo_issues (
  id bigserial primary key,
  audit_id bigint not null references seo_audits(id) on delete cascade,
  url text not null,
  code text not null,
  severity text not null,                 -- critical, high, medium, low
  message text not null,
  detail jsonb not null default '{}'
);
create index if not exists seo_issues_audit_idx on seo_issues (audit_id, severity);

create table if not exists seo_cwv_runs (
  id bigserial primary key,
  url text not null,
  strategy text not null,                 -- mobile, desktop
  performance integer,
  seo integer,
  accessibility integer,
  lcp_ms integer,
  cls numeric,
  tbt_ms integer,
  field_data jsonb,
  created_at timestamptz not null default now()
);

-- ------------------------------------------- content, approvals and products

create table if not exists seo_content_opportunities (
  id bigserial primary key,
  title text not null,
  platform text not null,                 -- google, facebook, instagram, whatsapp, tiktok, ai_search
  kind text not null,                     -- story, faq, category_copy, video, post
  keywords text[] not null default '{}',
  rationale text,
  source text not null,
  status text not null default 'open',    -- open, drafted, done, dismissed
  created_at timestamptz not null default now()
);

-- Everything the system proposes waits here for a human.
create table if not exists seo_approvals (
  id bigserial primary key,
  kind text not null,                     -- product_seo, social_post, content, seo_setting
  platform text not null default 'google',
  target_type text,
  target_id text,
  title text not null,
  proposed jsonb not null,
  current jsonb,
  rationale text,
  generated_by text not null,             -- template, gemini:<model>
  status text not null default 'pending', -- pending, approved, rejected, applied, superseded
  decided_by uuid references profiles(id),
  decided_at timestamptz,
  decision_note text,
  applied_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists seo_approvals_status_idx on seo_approvals (status, created_at desc);
create index if not exists seo_approvals_target_idx on seo_approvals (kind, target_type, target_id);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'seo_approvals_status_check') then
    alter table seo_approvals add constraint seo_approvals_status_check
      check (status in ('pending', 'approved', 'rejected', 'applied', 'superseded'));
  end if;
end $$;

-- Approved SEO wording for a product page. Product facts stay in products.
create table if not exists seo_product_overrides (
  product_id integer primary key references products(id) on delete cascade,
  title text,
  meta_description text,
  h1 text,
  image_alt text,
  approval_id bigint references seo_approvals(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- --------------------------------------------------- automation and reports

create table if not exists seo_job_runs (
  id bigserial primary key,
  job text not null,
  trigger text not null default 'cron',   -- cron, manual
  status text not null default 'running', -- running, ok, partial, failed, skipped
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  summary jsonb not null default '{}',
  error text
);
create index if not exists seo_job_runs_job_idx on seo_job_runs (job, started_at desc);

create table if not exists seo_reports (
  id bigserial primary key,
  period text not null,                   -- daily, weekly, monthly
  period_start date not null,
  period_end date not null,
  body jsonb not null,
  created_at timestamptz not null default now(),
  unique (period, period_start)
);

alter table attribution_sessions enable row level security;
alter table attribution_events enable row level security;
alter table order_attribution enable row level security;
alter table seo_keyword_clusters enable row level security;
alter table seo_keywords enable row level security;
alter table seo_search_snapshots enable row level security;
alter table seo_competitors enable row level security;
alter table seo_competitor_observations enable row level security;
alter table seo_audits enable row level security;
alter table seo_issues enable row level security;
alter table seo_cwv_runs enable row level security;
alter table seo_content_opportunities enable row level security;
alter table seo_approvals enable row level security;
alter table seo_product_overrides enable row level security;
alter table seo_job_runs enable row level security;
alter table seo_reports enable row level security;
