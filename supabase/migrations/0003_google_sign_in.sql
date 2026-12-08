set client_min_messages = warning;

-- Sign in with Google. A person can have a password, a Google account, or both.
-- google_sub is Google's permanent id for the account (it doesn't change if their email does).
--
-- How to apply: after 0002_teams.sql, paste into the Supabase SQL Editor and click Run.
-- Safe to run more than once.

alter table coaches add column if not exists google_sub text unique;
comment on column coaches.google_sub is 'Google account id, set when this person signs in with Google.';
