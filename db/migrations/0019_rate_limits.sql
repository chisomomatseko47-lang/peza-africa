-- Shared rate-limit counters, so limits hold across serverless instances.
-- Fixed windows: one row per (key, window start). Old rows are deleted by the
-- daily opportunities maintenance job. Server-only: RLS on, no policies.
create table if not exists rate_limit_hits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (key, window_start)
);
create index if not exists rate_limit_hits_window_idx on rate_limit_hits (window_start);
alter table rate_limit_hits enable row level security;
