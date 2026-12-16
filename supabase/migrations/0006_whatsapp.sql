set client_min_messages = warning;

-- A coach's connected WhatsApp Business number (Embedded Signup).
-- Webhooks use phone_number_id to find which team a message belongs to.
--
-- How to apply: after 0005_landing_analytics.sql, paste into the Supabase SQL
-- Editor and click Run. Safe to run more than once.

create table if not exists whatsapp_connections (
  team_id                 text primary key references teams (id) on delete cascade,
  phone_number_id         text not null unique,   -- Meta's id for the number, used in every API call
  waba_id                 text not null,          -- the WhatsApp Business Account that holds the number
  access_token_encrypted  text not null,          -- business token from Embedded Signup, AES-256-GCM
  details                 jsonb not null default '{}'::jsonb, -- number, name, business app or not, sync times
  connected_at            timestamptz not null default now()
);

alter table whatsapp_connections enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table whatsapp_connections from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table whatsapp_connections from authenticated;
  end if;
end $$;
