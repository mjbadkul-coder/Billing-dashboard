-- Billing Book: shared team database
--
-- Every record the app keeps (clients, assignments, invoices, compliance, settings)
-- is one row here: (col, id) identifies it, data holds the record as JSON.
-- Only signed-in users whose email is listed in team_members can read or change anything.

create table if not exists public.team_members (
  email      text primary key,
  role       text not null default 'member' check (role in ('admin', 'member')),
  added_at   timestamptz not null default now()
);

-- The firm's first admin. Add colleagues with:
--   insert into public.team_members (email) values ('colleague@example.com');
insert into public.team_members (email, role)
values ('mjbadkul@gmail.com', 'admin')
on conflict (email) do nothing;

create table if not exists public.records (
  col         text not null check (col in ('clients', 'assignments', 'invoices', 'compliance', 'settings')),
  id          text not null,
  data        jsonb not null,
  updated_at  timestamptz not null default now(),
  updated_by  text default (auth.jwt() ->> 'email'),
  primary key (col, id)
);

create or replace function public.records_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.jwt() ->> 'email';
  return new;
end;
$$;

drop trigger if exists records_touch on public.records;
create trigger records_touch
before insert or update on public.records
for each row execute function public.records_touch();

-- Is the signed-in user on the team?
create or replace function public.is_team_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members
    where lower(email) = lower(auth.jwt() ->> 'email')
  );
$$;

revoke all on function public.is_team_member() from public;
grant execute on function public.is_team_member() to authenticated;

alter table public.records enable row level security;
alter table public.team_members enable row level security;

drop policy if exists "team reads records" on public.records;
drop policy if exists "team adds records" on public.records;
drop policy if exists "team edits records" on public.records;
drop policy if exists "team deletes records" on public.records;

create policy "team reads records" on public.records
  for select to authenticated using (public.is_team_member());
create policy "team adds records" on public.records
  for insert to authenticated with check (public.is_team_member());
create policy "team edits records" on public.records
  for update to authenticated using (public.is_team_member()) with check (public.is_team_member());
create policy "team deletes records" on public.records
  for delete to authenticated using (public.is_team_member());

-- Team members may see who else is on the team; only the dashboard (or SQL) can change the list.
drop policy if exists "team sees team" on public.team_members;
create policy "team sees team" on public.team_members
  for select to authenticated using (public.is_team_member());

revoke all on public.records from anon;
revoke all on public.team_members from anon;
grant select, insert, update, delete on public.records to authenticated;
grant select on public.team_members to authenticated;

-- Live updates: colleagues' changes appear without reloading.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'records'
  ) then
    alter publication supabase_realtime add table public.records;
  end if;
end;
$$;
