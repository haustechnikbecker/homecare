-- HomeCare: Einladungslinks und transaktionale Erledigung
-- Im Supabase SQL Editor ausführen, nachdem schema.sql bereits erfolgreich ausgeführt wurde.

create table if not exists public.household_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  email text not null,
  token uuid not null default gen_random_uuid() unique,
  created_by uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '14 days'),
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists household_invites_household_idx
  on public.household_invites(household_id, created_at desc);

alter table public.household_invites enable row level security;

-- Kein direkter Tabellenzugriff für anonyme Nutzer oder Mitglieder.
revoke all on public.household_invites from anon, authenticated;

create or replace function public.create_household_invite(target_household uuid, invite_email text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_token uuid;
begin
  if auth.uid() is null then
    raise exception 'Bitte zuerst anmelden.';
  end if;
  if not public.is_household_owner(target_household) then
    raise exception 'Nur der Haushaltsinhaber kann Einladungen erstellen.';
  end if;
  if invite_email is null or position('@' in trim(invite_email)) < 2 then
    raise exception 'Bitte eine gültige E-Mail-Adresse eingeben.';
  end if;

  insert into public.household_invites(household_id, email, created_by)
  values (target_household, lower(trim(invite_email)), auth.uid())
  returning token into new_token;

  return new_token;
end;
$$;

create or replace function public.accept_household_invite(invite_token uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  current_email text;
  invite_row public.household_invites%rowtype;
begin
  if current_user_id is null then
    raise exception 'Bitte zuerst anmelden oder registrieren.';
  end if;

  select lower(u.email) into current_email
  from auth.users u where u.id = current_user_id;

  select * into invite_row
  from public.household_invites
  where token = invite_token
  for update;

  if not found then
    raise exception 'Diese Einladung ist ungültig.';
  end if;
  if invite_row.expires_at < now() then
    raise exception 'Diese Einladung ist abgelaufen. Bitte um einen neuen Einladungslink bitten.';
  end if;
  if invite_row.accepted_by is not null and invite_row.accepted_by <> current_user_id then
    raise exception 'Diese Einladung wurde bereits verwendet.';
  end if;
  if current_email is null or current_email <> lower(invite_row.email) then
    raise exception 'Bitte mit der E-Mail-Adresse anmelden, an die die Einladung gerichtet wurde.';
  end if;

  insert into public.household_members(household_id, user_id, role)
  values (invite_row.household_id, current_user_id, 'member')
  on conflict (household_id, user_id) do nothing;

  update public.household_invites
  set accepted_at = coalesce(accepted_at, now()), accepted_by = current_user_id
  where id = invite_row.id;

  return invite_row.household_id;
end;
$$;

create or replace function public.complete_task(target_task uuid, next_due_value date)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  task_row public.tasks%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Bitte zuerst anmelden.';
  end if;

  select * into task_row
  from public.tasks
  where id = target_task
  for update;

  if not found then
    raise exception 'Aufgabe nicht gefunden.';
  end if;
  if not public.is_household_member(task_row.household_id) then
    raise exception 'Kein Zugriff auf diese Aufgabe.';
  end if;

  insert into public.completions(task_id, household_id, completed_by, due_date)
  values (task_row.id, task_row.household_id, auth.uid(), task_row.next_due);

  update public.tasks
  set last_done = current_date, next_due = next_due_value
  where id = task_row.id;
end;
$$;

revoke all on function public.create_household_invite(uuid, text) from public, anon;
revoke all on function public.accept_household_invite(uuid) from public, anon;
revoke all on function public.complete_task(uuid, date) from public, anon;
grant execute on function public.create_household_invite(uuid, text) to authenticated;
grant execute on function public.accept_household_invite(uuid) to authenticated;
grant execute on function public.complete_task(uuid, date) to authenticated;
