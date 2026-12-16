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

# Turning on WhatsApp (Embedded Signup)

Coaches tap **Connect WhatsApp** on Channels. Meta's window opens; they sign in
with Facebook, pick or create their business portfolio and type their number:

- **A number already on the WhatsApp Business app**: they scan a QR code in the
  app. The number keeps working on their phone, and replies from either place
  land in GainsTalk. Their contacts come in so they can tick clients, and they
  can bring in up to 6 months of client chats (Meta allows this once, within
  24 hours of connecting).
- **A new number** (not on any WhatsApp): Meta texts or calls it with a code.
- A number on personal WhatsApp has to move to the WhatsApp Business app first.

One-time setup in the Meta app (GainsTalk is the Tech Provider):

1. Run `supabase/migrations/0006_whatsapp.sql` in the Supabase SQL Editor.
2. App Dashboard → Use cases → WhatsApp → Customize → **Tech Provider onboarding**:
   finish the steps (business verification is done).
3. App Review: request **Advanced Access** for `whatsapp_business_messaging` and
   `whatsapp_business_management`. Until it's approved, only people with a role on
   the app (admin, developer or tester) can connect.
4. Facebook Login for Business → Configurations → **Create**: login variation
   *WhatsApp Embedded Signup*, permissions `whatsapp_business_management` and
   `whatsapp_business_messaging`. Copy the configuration ID.
5. Facebook Login for Business → Settings: add `https://www.gainstalk.com` to
   **Allowed domains for the JavaScript SDK** and turn on *Login with the JavaScript SDK*.
6. WhatsApp → Configuration → Webhook: callback
   `https://www.gainstalk.com/api/webhooks/whatsapp`, verify token = the value of
   `WHATSAPP_VERIFY_TOKEN`. Subscribe to `messages`, `smb_message_echoes`,
   `history`, `smb_app_state_sync` and `account_update`.
7. Vercel → Environment Variables (Production): `WHATSAPP_CONFIG_ID`,
   `WHATSAPP_VERIFY_TOKEN` (any long random string), then redeploy.
   `META_APP_ID` and `META_APP_SECRET` are already there for Instagram.

Cost (Meta bills the coach, not GainsTalk): replies sent within 24 hours of the
client's last message are "service messages". Since October 1, 2026 Meta charges
for them after the first 1,000 per number each month (about $0.006 each in the US).
Each coach adds a payment method in WhatsApp Manager → Overview → Add payment method.
Messages that start a conversation (outside 24 hours) need a Meta-approved
template, which GainsTalk doesn't send yet: it copies the reply and opens WhatsApp.
