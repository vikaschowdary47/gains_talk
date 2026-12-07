-- GainsTalk database schema (Supabase / Postgres).
--
-- How to apply: Supabase dashboard -> SQL Editor -> paste this whole file -> Run.
-- Safe to run more than once.
--
-- Security model
--   * Only the GainsTalk server talks to this database, over DATABASE_URL.
--   * Row level security is ON for every table with NO policies, and the public
--     roles (anon, authenticated) have no grants. So the publishable key, or anyone
--     using it from a browser, can read or write nothing here.
--   * Every row that belongs to a coach carries coach_id. The server only ever
--     queries with the signed-in coach's id.
--   * Instagram access tokens are stored encrypted (AES-256-GCM) by the server.
--   * Passwords are stored as scrypt hashes, never as text.

create table if not exists coaches (
  id             text primary key,
  role           text not null check (role in ('owner', 'coach')),
  name           text not null default '',
  email          text unique check (email = lower(email)),
  password_hash  text,
  created_at     timestamptz not null default now()
);

-- The owner signs in with APP_PASSWORD, so this row has no email or password.
insert into coaches (id, role) values ('owner', 'owner') on conflict (id) do nothing;

create table if not exists coach_invites (
  code        text primary key,
  created_by  text references coaches (id) on delete set null,
  created_at  timestamptz not null default now(),
  used_by     text references coaches (id) on delete set null,
  used_at     timestamptz
);

-- One per coach: settings plus a version number that stops two saves
-- from silently overwriting each other.
create table if not exists workspaces (
  coach_id      text primary key references coaches (id) on delete cascade,
  settings      jsonb not null,
  webhook_log   jsonb not null default '[]'::jsonb,
  data_version  integer not null default 1,
  version       bigint not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- The coach's people. "is_client" is false for people they chose not to track.
create table if not exists clients (
  coach_id    text not null references coaches (id) on delete cascade,
  id          text not null,
  position    integer not null default 0,
  name        text not null default '',
  is_client   boolean not null default false,
  data        jsonb not null,
  updated_at  timestamptz not null default now(),
  primary key (coach_id, id)
);

create table if not exists messages (
  coach_id     text not null references coaches (id) on delete cascade,
  id           text not null,
  position     integer not null default 0,
  client_id    text not null,
  channel      text not null,
  direction    text not null check (direction in ('in', 'out')),
  status       text not null,
  external_id  text,
  sent_at      timestamptz,
  data         jsonb not null,
  updated_at   timestamptz not null default now(),
  primary key (coach_id, id)
);
create index if not exists messages_by_client on messages (coach_id, client_id, sent_at);
create index if not exists messages_by_status on messages (coach_id, status);
create index if not exists messages_by_external_id on messages (coach_id, channel, external_id) where external_id is not null;

-- Things the coach said they'd do ("I'll send a meal plan by Sunday").
create table if not exists coach_promises (
  coach_id    text not null references coaches (id) on delete cascade,
  id          text not null,
  position    integer not null default 0,
  client_id   text,
  done        boolean not null default false,
  data        jsonb not null,
  updated_at  timestamptz not null default now(),
  primary key (coach_id, id)
);

create table if not exists wins (
  coach_id    text not null references coaches (id) on delete cascade,
  id          text not null,
  position    integer not null default 0,
  client_id   text,
  type        text not null,
  data        jsonb not null,
  updated_at  timestamptz not null default now(),
  primary key (coach_id, id)
);

-- People who messaged but aren't on the client list. Name and handle only.
create table if not exists pending_contacts (
  coach_id    text not null references coaches (id) on delete cascade,
  id          text not null,
  position    integer not null default 0,
  data        jsonb not null,
  updated_at  timestamptz not null default now(),
  primary key (coach_id, id)
);

-- Coaches who asked for early access on gainstalk.com/coaches (owner's list).
create table if not exists leads (
  coach_id    text not null references coaches (id) on delete cascade,
  id          text not null,
  position    integer not null default 0,
  instagram   text not null default '',
  data        jsonb not null,
  updated_at  timestamptz not null default now(),
  primary key (coach_id, id)
);

-- A client's personal check-in link: gainstalk.com/checkin/<token>.
create table if not exists checkin_links (
  token       text primary key,
  coach_id    text not null references coaches (id) on delete cascade,
  client_id   text not null,
  created_at  timestamptz not null default now()
);
create index if not exists checkin_links_by_client on checkin_links (coach_id, client_id);

-- A coach's connected Instagram professional account. Webhooks use
-- instagram_user_id to find which coach a DM belongs to.
create table if not exists instagram_connections (
  coach_id                text primary key references coaches (id) on delete cascade,
  instagram_user_id       text not null unique,
  username                text,
  access_token_encrypted  text not null,
  expires_at              timestamptz,
  connected_at            timestamptz not null default now()
);

-- Failed and successful sign-ins, used to slow down password guessing.
create table if not exists login_attempts (
  id          bigint generated always as identity primary key,
  email       text not null default '',
  ip          text not null default '',
  succeeded   boolean not null,
  at          timestamptz not null default now()
);
create index if not exists login_attempts_by_email on login_attempts (email, at);
create index if not exists login_attempts_by_ip on login_attempts (ip, at);

-- Lock every table: no access through the public API keys.
do $$
declare t text;
begin
  foreach t in array array[
    'coaches', 'coach_invites', 'workspaces', 'clients', 'messages', 'coach_promises',
    'wins', 'pending_contacts', 'leads', 'checkin_links', 'instagram_connections', 'login_attempts'
  ] loop
    execute format('alter table %I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on table %I from anon', t);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on table %I from authenticated', t);
    end if;
  end loop;
end $$;

-- Private bucket for voice notes and check-in photos. Files are only served
-- through the app, to the coach they belong to.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('uploads', 'uploads', false, 26214400)
    on conflict (id) do update set public = false;
  end if;
end $$;
