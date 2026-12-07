# Moving GainsTalk to Supabase

About 10 minutes. You only do this once.

## 1. Create the tables

Supabase dashboard → your project → **SQL Editor** → **New query**. Paste the whole of
`supabase/migrations/0001_initial_schema.sql` and click **Run**. You should see
"Success. No rows returned".

This creates the tables, locks every one of them so the public (publishable) key
can't read anything, and makes a private `uploads` bucket for voice notes and photos.

## 2. Copy three values from Supabase

| Vercel variable | Where to find it |
| --- | --- |
| `DATABASE_URL` | **Connect** (top of the dashboard) → **Transaction pooler** → copy the URI and put your database password in place of `[YOUR-PASSWORD]` |
| `SUPABASE_URL` | **Settings → API keys** page, or the project URL: `https://<project-ref>.supabase.co` |
| `SUPABASE_SECRET_KEY` | **Settings → API keys** → **Secret keys** → create or reveal one (starts with `sb_secret_`) |

Then make one more yourself:

| `DATA_ENCRYPTION_KEY` | Run `openssl rand -base64 32` in Terminal and copy the output |

Never paste these into chat, code or a `NEXT_PUBLIC_` variable. `DATABASE_URL` and
the secret key give full access to all coach data.

## 3. Add them to Vercel

Vercel → gainstalk project → **Settings → Environment Variables**. Add the four
values for **Production** (and Preview if you use it). Keep the Upstash variables for
now: step 5 reads from them.

Also put them in `.env.local` on your laptop if you run the app there.

## 4. Deploy

Push to GitHub. Vercel deploys on its own.

## 5. Copy your data from Upstash

Log in to gainstalk.com as the owner → **Channels → Invite coaches**. Click
**Copy data**. It copies your clients, messages, coach accounts, check-in links and
files into Supabase, and shows what it copied. Upstash isn't changed, so it's safe
to run again.

Check your clients and messages look right.

## 6. Remove Upstash

Once everything looks right: Vercel → **Storage** → disconnect the Upstash database,
and delete `KV_REST_API_URL` and `KV_REST_API_TOKEN` from the environment variables.
The copy button disappears when they're gone.

## How it's secured

- Only the GainsTalk server talks to the database. Every table has row level
  security switched on with no rules, so the publishable key can read nothing.
- Every row carries the coach it belongs to, and the server only queries the
  signed-in coach's rows. Files sit in a per-coach folder in a private bucket.
- Passwords are scrypt hashes. Instagram tokens are encrypted (AES-256-GCM) with
  `DATA_ENCRYPTION_KEY`. If you change that key, coaches have to reconnect Instagram.
- Sign-in slows down after repeated wrong passwords (8 per email or 30 per network
  in 15 minutes).
- Two saves at the same moment (a webhook arriving while you tap Send) can't
  overwrite each other: each workspace has a version number and a save that loses
  the race reloads and retries.
