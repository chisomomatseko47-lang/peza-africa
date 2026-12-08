-- PEZA Stories: articles by approved sellers and PEZA staff.
--
-- Lifecycle: draft -> pending (submitted) -> published | rejected.
-- Staff (role admin) publish straight away; sellers wait for an admin.
-- An author editing a published story sends it back to pending.
-- archived = taken down by the author or an admin.
--
-- The server talks to these tables directly; RLS is on with no policies so
-- the public Supabase API can't read or write them.
--
-- Safe to re-run.

create table if not exists stories (
  id serial primary key,
  slug text not null unique,
  author_id uuid not null references profiles(id) on delete cascade,
  title text not null,
  excerpt text,
  cover_image text,
  body text not null default '',
  category text not null default 'business-tips',
  status text not null default 'draft',
  review_note text,
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  submitted_at timestamptz,
  published_at timestamptz,
  views integer not null default 0,
  likes integer not null default 0,
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'stories_status_check') then
    alter table stories add constraint stories_status_check
      check (status in ('draft', 'pending', 'published', 'rejected', 'archived'));
  end if;
end $$;

create index if not exists idx_stories_published on stories(published_at desc) where status = 'published';
create index if not exists idx_stories_author on stories(author_id, updated_at desc);
create index if not exists idx_stories_status on stories(status);

create table if not exists story_products (
  story_id integer not null references stories(id) on delete cascade,
  product_id integer not null references products(id) on delete cascade,
  position integer not null default 0,
  primary key (story_id, product_id)
);

create table if not exists story_likes (
  story_id integer not null references stories(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (story_id, user_id)
);

alter table stories enable row level security;
alter table story_products enable row level security;
alter table story_likes enable row level security;
