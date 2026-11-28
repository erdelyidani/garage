# Reusing the account system in another app

Garage's sign-in, invitation list, per-user data rules and sharing were written so they can be lifted
into the next project (the GeoMATES app). Nothing here is a separate package yet; this is the map of
what to take and what to leave.

## Take as they are

| Piece | File | What it does |
|---|---|---|
| Supabase client and environment | `src/cloud.js` (top: `HOSTED`, `sb`, `HOME_URL`, `ok`) | One client, hosted-or-preview switch, redirect address |
| Sign-in screen | `src/auth.jsx` | Sign in, create account, forgot password, recovery link, offline start from cache |
| Legal pages | `src/legal.jsx` | Privacy notice and terms, usable with or without the app around them |
| Offline outbox | `src/cloud.js` (`send`, `flush`, `enqueue`, `via`) | Queues changes made without a connection and sends them in order |
| Invitation list | `supabase/schema.sql` section 1 | `allowed_emails` table and the `check_invited` trigger on `auth.users` |
| Profiles | `supabase/schema.sql` section 2 and its policy | One settings row per account |
| Delete my account | `supabase/schema.sql` section 6c | `delete_my_account()` |
| Private file storage | `supabase/schema.sql` section 7 | One folder per account in the `files` bucket |

## Adapt

- `makeApi(user)` in `src/cloud.js`: keep the shape (`loadAll`, `saveSettings`, outbox), replace the
  car, entry and file calls with the new app's tables.
- `supabase/sharing.sql`: the pattern is "owner plus members, checked through two security-definer
  functions". Rename `car_members`, `is_car_owner`, `is_car_member` to the new shared thing.
- `AuthGate` renders `<App cloud={...} />` directly. Give it a `render` prop when the second app arrives.

## Leave

Everything about cars: `data.js`, `fuelprices.js`, `ocr.js`, `odo.jsx`, `export.js`, the screens.

## One Supabase project or two

A second app can share this project (same accounts, one invitation list) by adding its own tables
next to Garage's, or use a fresh project (separate accounts). Sharing is simpler for a family;
a public conference app should get its own project.
