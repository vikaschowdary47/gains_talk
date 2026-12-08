set client_min_messages = warning;

-- Teams: a gym (or a solo coach) owns the account and its clients; coaches join
-- the team and handle the clients assigned to them.
--
-- How to apply: after 0001_initial_schema.sql, paste this file into the
-- Supabase SQL Editor and click Run. Safe to run more than once.
--
-- Words used below
--   team    the account that owns the clients, messages and connected channels.
--           A solo coach is a team of one. Existing accounts become teams with
--           the same id, so no data moves.
--   admin   runs the team: sees every client, adds coaches, assigns clients.
--   coach   a team member: handles the clients assigned to them.

create table if not exists teams (
  id          text primary key,
  name        text not null default '',
  created_at  timestamptz not null default now()
);
alter table teams enable row level security;

-- Every existing account becomes its own team, run by that account.
insert into teams (id, name, created_at)
select id, name, created_at from coaches
on conflict (id) do nothing;

alter table coaches add column if not exists team_id text references teams (id) on delete cascade;
alter table coaches add column if not exists team_role text check (team_role in ('admin', 'coach'));
update coaches set team_id = id where team_id is null;
update coaches set team_role = 'admin' where team_role is null;
alter table coaches alter column team_id set not null;
alter table coaches alter column team_role set not null;
create index if not exists coaches_by_team on coaches (team_id);
comment on column coaches.role is 'Platform role: owner = the GainsTalk owner (signs in with APP_PASSWORD), coach = everyone else.';
comment on column coaches.team_role is 'Role inside the team: admin runs it, coach handles assigned clients.';

-- Team-owned data: rename coach_id to team_id and point it at teams.
do $$
declare t text;
begin
  foreach t in array array[
    'workspaces', 'clients', 'messages', 'coach_promises', 'wins',
    'pending_contacts', 'leads', 'checkin_links', 'instagram_connections'
  ] loop
    if exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = t and column_name = 'coach_id') then
      execute format('alter table %I rename column coach_id to team_id', t);
    end if;
    execute format('alter table %I drop constraint if exists %I', t, t || '_coach_id_fkey');
    if not exists (select 1 from pg_constraint where conname = t || '_team_id_fkey') then
      execute format('alter table %I add constraint %I foreign key (team_id) references teams (id) on delete cascade',
                     t, t || '_team_id_fkey');
    end if;
  end loop;
end $$;

-- Which coach handles each client (empty = the team admin handles them).
alter table clients add column if not exists assigned_coach_id text references coaches (id) on delete set null;
create index if not exists clients_by_assigned_coach on clients (team_id, assigned_coach_id);

-- An invite either creates a new account (team_id empty, owner only) or
-- adds a coach to an existing team.
alter table coach_invites add column if not exists team_id text references teams (id) on delete cascade;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table teams from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table teams from authenticated;
  end if;
end $$;
