-- Add Anuj (APRA) to the Billing Book team (full access).
insert into public.team_members (email, role)
values ('anuj@aprafirm.com', 'admin')
on conflict (email) do update set role = excluded.role;
