-- Add Mayank Jain's firm email to the Billing Book team (full access).
insert into public.team_members (email, role)
values ('mayank.jain@aprafirm.com', 'admin')
on conflict (email) do update set role = excluded.role;
