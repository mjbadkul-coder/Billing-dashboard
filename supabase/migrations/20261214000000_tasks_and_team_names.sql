-- Tasks tab + display names for "added by" / "done by".

-- 1. Allow task records in the shared records table.
alter table public.records drop constraint if exists records_col_check;
alter table public.records add constraint records_col_check
  check (col in ('clients', 'assignments', 'invoices', 'compliance', 'settings', 'tasks'));

-- 2. A display name for each team member (shown instead of the email address).
alter table public.team_members add column if not exists name text;

update public.team_members set name = 'Mayank' where lower(email) in ('mjbadkul@gmail.com', 'mayank.jain@aprafirm.com');
update public.team_members set name = 'Anuj'   where lower(email) = 'anuj@aprafirm.com';

-- 3. Removed from the team at the firm's request.
delete from public.team_members where lower(email) = 'itsuncut0@gmail.com';
