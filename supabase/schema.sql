-- HomeCare – Supabase-Grundstruktur
-- Im Supabase Dashboard unter SQL Editor > New query ausführen.
-- Das Skript ist für ein neues HomeCare-Projekt gedacht und kann erneut ausgeführt werden.

create extension if not exists pgcrypto;

-- 1) Tabellen
create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Unser Zuhause',
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  display_name text,
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null,
  description text,
  category text not null check (category in ('Haus', 'Garten', 'Pool', 'Technik', 'Fahrzeuge', 'Haushalt')),
  interval_value integer not null default 1 check (interval_value > 0),
  interval_unit text not null check (interval_unit in ('days', 'weeks', 'months', 'quarters', 'years')),
  next_due date not null,
  last_done date,
  assignee text not null default 'Beide' check (assignee in ('Beide', 'Mathias', 'Vivian')),
  cadence text not null default 'after' check (cadence in ('after', 'fixed')),
  is_archived boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, household_id)
);

create table if not exists public.completions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  household_id uuid not null,
  completed_by uuid references auth.users(id) on delete set null,
  completed_at timestamptz not null default now(),
  due_date date not null,
  foreign key (task_id, household_id)
    references public.tasks(id, household_id) on delete cascade
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists tasks_household_due_idx on public.tasks(household_id, next_due) where is_archived = false;
create index if not exists completions_household_completed_idx on public.completions(household_id, completed_at desc);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);

-- 2) Sichere Hilfsfunktionen für die Rechteprüfung
create or replace function public.is_household_member(target_household uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.household_members hm
    where hm.household_id = target_household
      and hm.user_id = auth.uid()
  );
$$;

create or replace function public.is_household_owner(target_household uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.household_members hm
    where hm.household_id = target_household
      and hm.user_id = auth.uid()
      and hm.role = 'owner'
  );
$$;

-- 3) Erstellt einen Haushalt und trägt den Ersteller direkt als Eigentümer ein.
create or replace function public.create_household(household_name text default 'Unser Zuhause')
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_household_id uuid;
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Bitte zuerst anmelden.';
  end if;

  insert into public.households (name, created_by)
  values (coalesce(nullif(trim(household_name), ''), 'Unser Zuhause'), current_user_id)
  returning id into new_household_id;

  insert into public.household_members (household_id, user_id, role)
  values (new_household_id, current_user_id, 'owner');

  return new_household_id;
end;
$$;

-- Fügt einen bereits in Supabase Auth eingeladenen/registrierten Benutzer hinzu.
-- Aufrufbar nur durch Eigentümer dieses Haushalts.
create or replace function public.add_household_member_by_email(target_household uuid, member_email text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  invited_user_id uuid;
begin
  if not public.is_household_owner(target_household) then
    raise exception 'Nur der Eigentümer darf Mitglieder hinzufügen.';
  end if;

  select u.id into invited_user_id
  from auth.users u
  where lower(u.email) = lower(trim(member_email))
  limit 1;

  if invited_user_id is null then
    raise exception 'Kein Benutzer mit dieser E-Mail gefunden. Bitte die Person zuerst unter Authentication > Users einladen.';
  end if;

  insert into public.household_members (household_id, user_id, role)
  values (target_household, invited_user_id, 'member')
  on conflict (household_id, user_id) do nothing;

  return invited_user_id;
end;
$$;

revoke all on function public.is_household_member(uuid) from public, anon;
revoke all on function public.is_household_owner(uuid) from public, anon;
revoke all on function public.create_household(text) from public, anon;
revoke all on function public.add_household_member_by_email(uuid, text) from public, anon;
grant execute on function public.is_household_member(uuid) to authenticated;
grant execute on function public.is_household_owner(uuid) to authenticated;
grant execute on function public.create_household(text) to authenticated;
grant execute on function public.add_household_member_by_email(uuid, text) to authenticated;

-- 4) Automatische Aktualisierung von updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists tasks_set_updated_at on public.tasks;
create trigger tasks_set_updated_at
before update on public.tasks
for each row execute function public.set_updated_at();

-- 5) Row Level Security: Daten sind nur für Mitglieder des eigenen Haushalts sichtbar.
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.tasks enable row level security;
alter table public.completions enable row level security;
alter table public.push_subscriptions enable row level security;

drop policy if exists "households_select_members" on public.households;
create policy "households_select_members" on public.households
for select to authenticated
using (public.is_household_member(id));

drop policy if exists "households_update_owner" on public.households;
create policy "households_update_owner" on public.households
for update to authenticated
using (public.is_household_owner(id))
with check (public.is_household_owner(id));

drop policy if exists "members_select_household" on public.household_members;
create policy "members_select_household" on public.household_members
for select to authenticated
using (public.is_household_member(household_id));

drop policy if exists "members_delete_owner" on public.household_members;
create policy "members_delete_owner" on public.household_members
for delete to authenticated
using (public.is_household_owner(household_id) and role <> 'owner');

drop policy if exists "tasks_members_all" on public.tasks;
create policy "tasks_members_all" on public.tasks
for all to authenticated
using (public.is_household_member(household_id))
with check (public.is_household_member(household_id));

drop policy if exists "completions_members_select" on public.completions;
create policy "completions_members_select" on public.completions
for select to authenticated
using (public.is_household_member(household_id));

drop policy if exists "completions_members_insert" on public.completions;
create policy "completions_members_insert" on public.completions
for insert to authenticated
with check (
  public.is_household_member(household_id)
  and (completed_by is null or completed_by = auth.uid())
);

drop policy if exists "push_own_subscriptions" on public.push_subscriptions;
create policy "push_own_subscriptions" on public.push_subscriptions
for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

-- 6) Tabellenrechte für angemeldete Benutzer
 grant usage on schema public to authenticated;
 grant select, update on public.households to authenticated;
 grant select, delete on public.household_members to authenticated;
 grant select, insert, update, delete on public.tasks to authenticated;
 grant select, insert on public.completions to authenticated;
 grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- Fertig. Der erste Haushalt wird später über create_household('Unser Zuhause') angelegt.
