-- Garage: database setup for Supabase.
-- Paste this whole file into the Supabase SQL Editor and press Run. It is safe to run more than once.
-- Every table is locked so that an account can only read and change its own rows.

-- 1. Invite list: only these email addresses may create an account.
create table if not exists public.allowed_emails (
  email text primary key,
  added_at timestamptz not null default now()
);
alter table public.allowed_emails enable row level security;
-- No policies on purpose: nobody can read or change the list from the app. You manage it here in the dashboard.

create or replace function public.check_invited()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.allowed_emails where lower(email) = lower(new.email)) then
    raise exception 'Registration is by invitation only.';
  end if;
  return new;
end $$;

drop trigger if exists garage_check_invited on auth.users;
create trigger garage_check_invited before insert on auth.users
  for each row execute function public.check_invited();

-- 2. Per-account settings: design, language, budgets, recurring costs, car notes.
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 3. Cars.
create table if not exists public.cars (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  make text not null default '',
  year int,
  plate text not null default '',
  fuel_type text not null default 'petrol',
  tank numeric not null default 50,
  start_odo int not null default 0,
  photo_path text,
  created_at timestamptz not null default now()
);

-- 4. Log entries: fill-ups, maintenance and other costs.
create table if not exists public.entries (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  car_id uuid not null references public.cars on delete cascade,
  type text not null check (type in ('fuel', 'service', 'cost')),
  kind text not null,
  cat text not null check (cat in ('fuel', 'maint', 'fixed', 'other')),
  date date not null,
  amount numeric not null check (amount >= 0),
  odo int,
  litres numeric,
  full_tank boolean,
  station text,
  workshop text,
  note text,
  tag text,
  lat double precision,
  lng double precision,
  loc_src text,
  created_at timestamptz not null default now()
);
create index if not exists entries_car_date on public.entries (car_id, date);

-- 5. Attached photos and PDFs. The file itself lives in Storage; this row describes it.
create table if not exists public.files (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  car_id uuid references public.cars on delete cascade,
  ref text not null,            -- the entry id, or doc-<id> for a car document
  name text not null,
  kind text not null check (kind in ('image', 'pdf')),
  pages int,
  size int,
  path text not null,           -- location in the "files" storage bucket
  thumb text,                   -- small preview as a data URL
  created_at timestamptz not null default now()
);
create index if not exists files_ref on public.files (ref);

-- 6. Lock every table to its owner.
alter table public.profiles enable row level security;
alter table public.cars enable row level security;
alter table public.entries enable row level security;
alter table public.files enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "own cars" on public.cars;
create policy "own cars" on public.cars for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

drop policy if exists "own entries" on public.entries;
create policy "own entries" on public.entries for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

drop policy if exists "own files" on public.files;
create policy "own files" on public.files for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- 6b. Let signed-in accounts use the tables at all. The policies above then limit each account to its own rows.
-- Visitors who are not signed in get no access.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.cars, public.entries, public.files to authenticated;

-- 6c. "Delete my account": removes the signed-in account; its cars, entries and file records go with it.
create or replace function public.delete_my_account()
returns void language sql security definer set search_path = public as $$
  delete from auth.users where id = auth.uid();
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- 7. Private storage for photos and PDFs. Each account can only reach the folder named after its own id.
insert into storage.buckets (id, name, public) values ('files', 'files', false)
  on conflict (id) do nothing;

drop policy if exists "garage own files read" on storage.objects;
create policy "garage own files read" on storage.objects for select to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "garage own files write" on storage.objects;
create policy "garage own files write" on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "garage own files change" on storage.objects;
create policy "garage own files change" on storage.objects for update to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "garage own files delete" on storage.objects;
create policy "garage own files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 8. Your invite list. Put in the real addresses, one per line, then run this file.
-- insert into public.allowed_emails (email) values
--   ('you@example.com'),
--   ('partner@example.com')
-- on conflict do nothing;
