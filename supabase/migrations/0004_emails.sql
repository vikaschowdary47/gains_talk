set client_min_messages = warning;

-- Email: verify an address, reset a forgotten password.
--
-- How to apply: after 0003_google_sign_in.sql, paste into the Supabase SQL Editor
-- and click Run. Safe to run more than once.

-- When the person proved they own their email (a link we sent, or Google).
alter table coaches add column if not exists email_verified_at timestamptz;
-- Logins started before this moment stop working (set when a password is reset).
alter table coaches add column if not exists sessions_valid_after timestamptz;

-- People who signed in with Google have a verified email already.
update coaches set email_verified_at = coalesce(email_verified_at, now()) where google_sub is not null;

-- One-time links sent by email. Only a hash of the token is stored, so a copy
-- of this table can't be used to reset anyone's password.
create table if not exists email_tokens (
  token_hash  text primary key,
  coach_id    text not null references coaches (id) on delete cascade,
  purpose     text not null check (purpose in ('reset_password', 'verify_email')),
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists email_tokens_by_coach on email_tokens (coach_id, purpose);

alter table email_tokens enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on table email_tokens from anon; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then revoke all on table email_tokens from authenticated; end if;
end $$;
