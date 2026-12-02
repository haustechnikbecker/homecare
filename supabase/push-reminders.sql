-- HomeCare Push-Erinnerungen
-- Die Tabelle push_subscriptions existiert bereits aus schema.sql.
-- Diese Tabelle verhindert doppelte Erinnerungen und steuert den Rhythmus:
-- erste Nachricht am Fälligkeitstag, zweite nach 2 Tagen, danach alle 3 Tage.

create table if not exists public.push_reminder_state (
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  due_date date not null,
  last_sent_on date not null,
  send_count integer not null default 1 check (send_count > 0),
  primary key (task_id, user_id, due_date)
);

alter table public.push_reminder_state enable row level security;
revoke all on public.push_reminder_state from anon, authenticated;

create index if not exists push_reminder_state_user_idx
  on public.push_reminder_state(user_id, last_sent_on desc);

-- Der Server-Cron verwendet einen Supabase Secret Key und umgeht RLS.
-- Es wird absichtlich keine Browser-Policy für diese interne Tabelle angelegt.
