-- Garage: shared cars and the read-only service-book link.
-- Paste this whole file into the Supabase SQL Editor and press Run. It is safe to run more than once.
-- It adds to schema.sql and does not change or remove anything that is already stored.

-- 1. Who else may use a car. The owner stays the owner; members can read and add to the car's log.
create table if not exists public.car_members (
  car_id uuid not null references public.cars on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  added_at timestamptz not null default now(),
  primary key (car_id, user_id)
);
alter table public.car_members enable row level security;

-- These two checks run with the function owner's rights so that the rules below can ask
-- "is this my car?" without the tables' own rules getting in each other's way.
create or replace function public.is_car_owner(c uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.cars where id = c and owner = auth.uid());
$$;
create or replace function public.is_car_member(c uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.cars where id = c and owner = auth.uid())
      or exists (select 1 from public.car_members where car_id = c and user_id = auth.uid());
$$;

drop policy if exists "see memberships" on public.car_members;
create policy "see memberships" on public.car_members for select to authenticated
  using (user_id = (select auth.uid()) or public.is_car_owner(car_id));
-- The owner can remove anyone; a member can leave.
drop policy if exists "end membership" on public.car_members;
create policy "end membership" on public.car_members for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_car_owner(car_id));
grant select, delete on public.car_members to authenticated;

-- 2. Members can see the car, and read and write its entries and file records.
drop policy if exists "shared cars read" on public.cars;
create policy "shared cars read" on public.cars for select to authenticated
  using (public.is_car_member(id));

drop policy if exists "shared entries read" on public.entries;
create policy "shared entries read" on public.entries for select to authenticated
  using (public.is_car_member(car_id));
drop policy if exists "shared entries add" on public.entries;
create policy "shared entries add" on public.entries for insert to authenticated
  with check (public.is_car_member(car_id) and owner = (select auth.uid()));
drop policy if exists "shared entries change" on public.entries;
create policy "shared entries change" on public.entries for update to authenticated
  using (public.is_car_member(car_id)) with check (public.is_car_member(car_id));
drop policy if exists "shared entries delete" on public.entries;
create policy "shared entries delete" on public.entries for delete to authenticated
  using (public.is_car_member(car_id));

drop policy if exists "shared files read" on public.files;
create policy "shared files read" on public.files for select to authenticated
  using (public.is_car_member(car_id));
drop policy if exists "shared files add" on public.files;
create policy "shared files add" on public.files for insert to authenticated
  with check (public.is_car_member(car_id) and owner = (select auth.uid()));

-- Photos and PDFs stay in the folder of whoever uploaded them. Members may open the ones that belong to a shared car.
drop policy if exists "garage shared files read" on storage.objects;
create policy "garage shared files read" on storage.objects for select to authenticated
  using (bucket_id = 'files' and (
    exists (select 1 from public.files f where f.path = objects.name and public.is_car_member(f.car_id))
    or exists (select 1 from public.cars c where c.photo_path = objects.name and public.is_car_member(c.id))
  ));

-- 3. Share a car with another account by its email address. Only the owner can do this,
-- and the other person must already have a Garage account.
create or replace function public.share_car(p_car uuid, p_email text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v uuid;
begin
  if not exists (select 1 from public.cars where id = p_car and owner = auth.uid()) then
    raise exception 'not_owner';
  end if;
  select id into v from auth.users where lower(email) = lower(trim(p_email));
  if v is null then raise exception 'no_such_user'; end if;
  if v = auth.uid() then raise exception 'self'; end if;
  insert into public.car_members (car_id, user_id) values (p_car, v) on conflict do nothing;
  return lower(trim(p_email));
end $$;
revoke all on function public.share_car(uuid, text) from public, anon;
grant execute on function public.share_car(uuid, text) to authenticated;

-- The people on the cars I can see, so the app can show who added an entry.
create or replace function public.garage_people()
returns table (car_id uuid, user_id uuid, email text, is_owner boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.owner, u.email::text, true
    from public.cars c join auth.users u on u.id = c.owner
   where public.is_car_member(c.id)
  union all
  select m.car_id, m.user_id, u.email::text, false
    from public.car_members m join auth.users u on u.id = m.user_id
   where public.is_car_member(m.car_id);
$$;
revoke all on function public.garage_people() from public, anon;
grant execute on function public.garage_people() to authenticated;

-- 4. Service-book links. Anyone with the link can read the car's maintenance history, nothing else.
-- Deleting the row turns the link off.
create table if not exists public.car_shares (
  token text primary key default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  car_id uuid not null references public.cars on delete cascade,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  with_cost boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.car_shares enable row level security;
drop policy if exists "own links" on public.car_shares;
create policy "own links" on public.car_shares for all to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()) and public.is_car_owner(car_id));
grant select, insert, delete on public.car_shares to authenticated;

create or replace function public.service_book(p_token text)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'car', json_build_object('name', c.name, 'make', c.make, 'year', c.year),
    'with_cost', s.with_cost,
    'entries', coalesce((
      select json_agg(json_build_object(
        'date', e.date, 'kind', e.kind, 'odo', e.odo, 'workshop', e.workshop, 'note', e.note,
        'amount', case when s.with_cost then e.amount end) order by e.date desc)
      from public.entries e where e.car_id = c.id and e.cat = 'maint'), '[]'::json))
  from public.car_shares s join public.cars c on c.id = s.car_id
  where s.token = p_token;
$$;
revoke all on function public.service_book(text) from public;
grant execute on function public.service_book(text) to anon, authenticated;
