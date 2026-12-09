set client_min_messages = warning;

-- Landing page analytics, kept in your own database (no third-party trackers,
-- no cookies, no names or emails). One row per visit to gainstalk.com.
--
-- How to apply: after 0004_emails.sql, paste into the Supabase SQL Editor and
-- click Run. Safe to run more than once.

create table if not exists landing_visits (
  id           text primary key,             -- random id made by the visitor's browser for this visit
  started_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  source       text not null default 'direct', -- youtube, instagram, tiktok, google, direct...
  medium       text not null default '',       -- shorts, long-form, bio, channel...
  campaign     text not null default '',       -- e.g. the video's name
  referrer     text not null default '',       -- the site they came from (host only)
  device       text not null default '',       -- mobile or desktop
  country      text not null default '',
  max_scroll   integer not null default 0,     -- furthest point reached, % of the page
  last_section text not null default '',       -- the last section they saw before leaving
  sections     text[] not null default '{}',   -- every section they saw
  clicks       text[] not null default '{}',   -- buttons they pressed (start_free, google, login, contact...)
  demo_used    boolean not null default false,
  seconds      integer not null default 0
);
create index if not exists landing_visits_by_time on landing_visits (started_at);

-- Which visit an account came from, so sign-ups can be counted per source.
alter table coaches add column if not exists signup_visit_id text;

alter table landing_visits enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on table landing_visits from anon; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then revoke all on table landing_visits from authenticated; end if;
end $$;
