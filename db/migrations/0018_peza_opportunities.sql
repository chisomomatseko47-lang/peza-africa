-- PEZA Opportunities: jobs, gigs, internships, learning and business
-- opportunities, with employer verification, moderation, applications,
-- CVs, alerts and an automation log.
--
-- Access model (same as the rest of PEZA): the browser never talks to these
-- tables. All reads and writes go through the tRPC server, which checks the
-- signed-in user's role and ownership. RLS is ENABLED with NO policies, so
-- the public Supabase REST API (anon/authenticated keys) can neither read
-- nor write any of these tables.
--
-- The legacy `jobs` / `job_applications` tables are left untouched. They hold
-- demo rows from 0001_seed.sql and are no longer shown anywhere; drop them
-- once you've confirmed nothing else reads them.
--
-- Safe to re-run.

-- ── Employers ────────────────────────────────────────────────────────────────
create table if not exists employers (
  id serial primary key,
  owner_id uuid not null references profiles(id) on delete cascade,
  slug text not null unique,
  name text not null,
  kind text not null default 'company',            -- company | government | ngo | international | individual | institution
  sector text,
  description text,
  website text,
  email text,
  phone text,
  province text,
  town text,
  logo_url text,
  verification_status text not null default 'unverified',
  verified_at timestamptz,
  verified_by uuid references profiles(id),
  status_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'employers_verification_check') then
    alter table employers add constraint employers_verification_check
      check (verification_status in ('unverified', 'pending', 'verified', 'rejected', 'suspended'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'employers_kind_check') then
    alter table employers add constraint employers_kind_check
      check (kind in ('company', 'government', 'ngo', 'international', 'individual', 'institution'));
  end if;
end $$;
create index if not exists idx_employers_owner on employers(owner_id);
create index if not exists idx_employers_status on employers(verification_status);

-- What an employer sends to prove who they are. Reviewed by a person;
-- verification can never be bought (no payment column links here).
create table if not exists employer_verifications (
  id serial primary key,
  employer_id integer not null references employers(id) on delete cascade,
  submitted_by uuid not null references profiles(id) on delete cascade,
  registration_number text,                        -- PACRA / institution registration
  tpin text,
  contact_name text not null,
  contact_role text not null,
  contact_phone text not null,
  contact_email text,
  authority_statement text not null,               -- why this person may publish for the employer
  evidence_urls jsonb not null default '[]',       -- private storage paths, never public URLs
  status text not null default 'pending',          -- pending | approved | rejected
  review_note text,
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_employer_verifications_employer on employer_verifications(employer_id, created_at desc);
create index if not exists idx_employer_verifications_pending on employer_verifications(created_at) where status = 'pending';

-- ── Sources (where listings come from) ───────────────────────────────────────
create table if not exists opportunity_sources (
  id serial primary key,
  name text not null,
  kind text not null default 'manual',             -- manual | employer | partner | feed | api
  url text,
  terms_note text,                                 -- how PEZA is permitted to use this source
  approved boolean not null default false,
  approved_by uuid references profiles(id),
  active boolean not null default true,
  last_run_at timestamptz,
  created_at timestamptz not null default now()
);

-- ── Opportunities ────────────────────────────────────────────────────────────
create table if not exists opportunities (
  id serial primary key,
  slug text not null unique,
  department text not null,                        -- jobs | gigs | internships | learning | business
  title text not null,
  category text not null,
  employer_id integer references employers(id) on delete set null,
  organisation_name text not null,                 -- shown name; equals employer name when linked
  posted_by uuid references profiles(id) on delete set null,
  summary text,
  description text not null,
  requirements jsonb not null default '[]',
  qualifications text,
  education_level text,                            -- minimum asked for, see shared/opportunities.ts
  experience_level text,                           -- none | entry | mid | senior
  no_experience_ok boolean not null default false,
  employment_type text,                            -- full_time | part_time | contract | temporary | casual | internship | attachment | apprenticeship | volunteer | one_off
  work_mode text not null default 'onsite',        -- onsite | remote | hybrid
  province text,                                   -- null for remote / nationwide
  town text,
  nationwide boolean not null default false,
  international boolean not null default false,
  salary_min integer,                              -- whole kwacha
  salary_max integer,
  salary_period text,                              -- hour | day | week | month | year | once
  salary_currency text not null default 'ZMW',
  compensation text not null default 'unspecified',-- paid | unpaid | stipend | unspecified
  funding_type text,                               -- business: grant | loan | investment | tender | competition | training | partnership | other
  cost_type text,                                  -- learning: free | paid | scholarship | partial | unspecified
  cost_note text,
  how_to_apply text not null,
  apply_url text,
  apply_email text,
  apply_phone text,
  apply_on_peza boolean not null default false,
  deadline date,
  source_id integer references opportunity_sources(id) on delete set null,
  source_type text not null default 'employer',    -- employer | admin | partner | feed
  source_name text,
  source_url text,
  collected_at timestamptz not null default now(),
  last_checked_at timestamptz,
  expires_at timestamptz,
  status text not null default 'pending_review',
  verification text not null default 'unverified', -- unverified | source_checked | employer_verified
  risk_score integer not null default 0,
  risk_flags jsonb not null default '[]',
  dedupe_key text,
  duplicate_of integer references opportunities(id) on delete set null,
  link_status text,                                -- ok | broken | unchecked
  promoted boolean not null default false,         -- paid placement: always labelled, never affects verification
  promoted_until timestamptz,
  views integer not null default 0,
  review_note text,
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(organisation_name, '') || ' ' || coalesce(category, '') || ' ' || coalesce(town, '') || ' ' || coalesce(province, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(summary, '') || ' ' || coalesce(description, '')), 'C')
  ) stored
);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'opportunities_department_check') then
    alter table opportunities add constraint opportunities_department_check
      check (department in ('jobs', 'gigs', 'internships', 'learning', 'business'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'opportunities_status_check') then
    alter table opportunities add constraint opportunities_status_check
      check (status in ('draft', 'pending_review', 'published', 'paused', 'closed', 'expired', 'rejected', 'removed'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'opportunities_verification_check') then
    alter table opportunities add constraint opportunities_verification_check
      check (verification in ('unverified', 'source_checked', 'employer_verified'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'opportunities_salary_check') then
    alter table opportunities add constraint opportunities_salary_check
      check (salary_min is null or salary_max is null or salary_min <= salary_max);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'opportunities_compensation_check') then
    alter table opportunities add constraint opportunities_compensation_check
      check (compensation in ('paid', 'unpaid', 'stipend', 'unspecified'));
  end if;
end $$;
create index if not exists idx_opps_live on opportunities(department, published_at desc) where status = 'published';
create index if not exists idx_opps_live_province on opportunities(province, department) where status = 'published';
create index if not exists idx_opps_live_category on opportunities(category) where status = 'published';
create index if not exists idx_opps_deadline on opportunities(deadline) where status = 'published';
create index if not exists idx_opps_status on opportunities(status, created_at);
create index if not exists idx_opps_employer on opportunities(employer_id, status);
create index if not exists idx_opps_posted_by on opportunities(posted_by);
create index if not exists idx_opps_dedupe on opportunities(dedupe_key);
create index if not exists idx_opps_search on opportunities using gin(search);

-- Every moderation step, kept forever.
create table if not exists opportunity_reviews (
  id serial primary key,
  opportunity_id integer not null references opportunities(id) on delete cascade,
  actor_id uuid references profiles(id) on delete set null,   -- null = automation
  action text not null,
  note text,
  detail jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_opp_reviews_opp on opportunity_reviews(opportunity_id, created_at desc);

create table if not exists opportunity_reports (
  id serial primary key,
  opportunity_id integer not null references opportunities(id) on delete cascade,
  reporter_id uuid references profiles(id) on delete set null,
  reason text not null,                            -- scam | fee_requested | fake_employer | misleading_pay | expired | wrong_info | offensive | other
  details text,
  status text not null default 'open',             -- open | investigating | resolved | dismissed
  resolution text,
  handled_by uuid references profiles(id),
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_opp_reports_open on opportunity_reports(created_at) where status in ('open', 'investigating');
create index if not exists idx_opp_reports_opp on opportunity_reports(opportunity_id);

create table if not exists saved_opportunities (
  user_id uuid not null references profiles(id) on delete cascade,
  opportunity_id integer not null references opportunities(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, opportunity_id)
);

-- ── Job seekers ─────────────────────────────────────────────────────────────
create table if not exists seeker_profiles (
  user_id uuid primary key references profiles(id) on delete cascade,
  headline text,
  province text,
  town text,
  education_level text,
  experience_level text,
  skills jsonb not null default '[]',
  languages jsonb not null default '[]',
  interests jsonb not null default '[]',           -- departments / categories they care about
  visible_to_employers boolean not null default false,  -- consent for verified employers to find them
  ai_assist_consent boolean not null default false,     -- consent to send their own text to the AI provider
  updated_at timestamptz not null default now()
);

create table if not exists cvs (
  id serial primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  title text not null default 'My CV',
  template text not null default 'graduate',       -- school_leaver | graduate | professional | trades | career_change
  data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_cvs_user on cvs(user_id, updated_at desc);

create table if not exists opportunity_applications (
  id serial primary key,
  opportunity_id integer not null references opportunities(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  cv_id integer references cvs(id) on delete set null,
  cv_snapshot jsonb,                               -- what the employer sees; frozen at submission
  cover_letter text,
  channel text not null default 'external',        -- peza (sent through PEZA) | external (applied on the employer's site/email)
  status text not null default 'draft',
  status_source text not null default 'self',      -- self | employer
  employer_note text,
  interview_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, opportunity_id)
);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'opportunity_applications_status_check') then
    alter table opportunity_applications add constraint opportunity_applications_status_check
      check (status in ('draft', 'ready', 'submitted', 'received', 'under_review', 'interview', 'offered', 'unsuccessful', 'withdrawn'));
  end if;
end $$;
create index if not exists idx_opp_apps_opp on opportunity_applications(opportunity_id, status);
create index if not exists idx_opp_apps_user on opportunity_applications(user_id, updated_at desc);

create table if not exists application_events (
  id serial primary key,
  application_id integer not null references opportunity_applications(id) on delete cascade,
  status text not null,
  source text not null,                            -- self | employer | system
  note text,
  actor_id uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_app_events_app on application_events(application_id, created_at);

-- ── Alerts ──────────────────────────────────────────────────────────────────
create table if not exists opportunity_alerts (
  user_id uuid primary key references profiles(id) on delete cascade,
  departments jsonb not null default '[]',
  categories jsonb not null default '[]',
  provinces jsonb not null default '[]',
  education_level text,
  employment_types jsonb not null default '[]',
  min_salary integer,
  verified_only boolean not null default false,
  frequency text not null default 'weekly',        -- instant | daily | weekly | off
  in_app boolean not null default true,
  email boolean not null default false,
  whatsapp boolean not null default false,
  email_consent_at timestamptz,
  whatsapp_consent_at timestamptz,
  last_sent_at timestamptz,
  updated_at timestamptz not null default now()
);

-- One row per notice a user has been told about, so nothing is sent twice.
create table if not exists opportunity_notices (
  user_id uuid not null references profiles(id) on delete cascade,
  opportunity_id integer not null references opportunities(id) on delete cascade,
  kind text not null,                              -- match | closing_soon
  channel text not null,                           -- in_app | email | whatsapp
  created_at timestamptz not null default now(),
  primary key (user_id, opportunity_id, kind, channel)
);

-- ── Automation & pricing ────────────────────────────────────────────────────
create table if not exists automation_runs (
  id serial primary key,
  job text not null,
  status text not null default 'running',          -- running | ok | failed
  stats jsonb not null default '{}',
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists idx_automation_runs_job on automation_runs(job, started_at desc);

-- Employer packages. Prices are set by admins here, never in code.
-- Nothing is seeded: an empty table means "contact PEZA for pricing".
create table if not exists employer_plans (
  id serial primary key,
  code text not null unique,
  name text not null,
  description text,
  price_ngwee integer,                             -- null = on request
  billing_period text,                             -- once | month | year
  features jsonb not null default '[]',
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

alter table employers enable row level security;
alter table employer_verifications enable row level security;
alter table opportunity_sources enable row level security;
alter table opportunities enable row level security;
alter table opportunity_reviews enable row level security;
alter table opportunity_reports enable row level security;
alter table saved_opportunities enable row level security;
alter table seeker_profiles enable row level security;
alter table cvs enable row level security;
alter table opportunity_applications enable row level security;
alter table application_events enable row level security;
alter table opportunity_alerts enable row level security;
alter table opportunity_notices enable row level security;
alter table automation_runs enable row level security;
alter table employer_plans enable row level security;
